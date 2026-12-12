const GROUP_ID = "701042857";
const COOKIE = "__Host-silvermart_session";
const STATE_COOKIE = "__Host-silvermart_oauth";
const SESSION_SECONDS = 8 * 60 * 60;
const OAUTH_BASE = "https://apis.roblox.com/oauth";

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromB64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function randomToken(length = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return b64url(bytes);
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}
async function seal(payload, secret) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  return body + "." + await sign(body, secret);
}
async function unseal(value, secret) {
  if (!value || !secret) return null;
  const [body, signature] = value.split(".");
  if (!body || !signature) return null;
  const expected = await sign(body, secret);
  if (signature.length !== expected.length) return null;
  const a = new TextEncoder().encode(signature), b = new TextEncoder().encode(expected);
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a[i] ^ b[i];
  if (diff !== 0) return null;
  try { return JSON.parse(new TextDecoder().decode(fromB64url(body))); } catch { return null; }
}
function cookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  const item = header.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null;
}
function setCookie(name, value, maxAge) {
  return name + "=" + encodeURIComponent(value) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge;
}
function clearCookie(name) {
  return name + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
function json(data, status=200, headers={}) {
  return new Response(JSON.stringify(data), {status, headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers}});
}
function redirect(url, headers={}) {
  const out = new Headers({Location:url});
  for (const [key,value] of Object.entries(headers)) {
    if (Array.isArray(value)) value.forEach(item => out.append(key,item));
    else out.set(key,value);
  }
  return new Response(null, {status:302,headers:out});
}
async function getGroupRole(userId) {
  const response = await fetch("https://groups.roblox.com/v2/users/" + encodeURIComponent(userId) + "/groups/roles", {headers:{"Accept":"application/json"}});
  if (!response.ok) throw new Error("Roblox group lookup failed (" + response.status + ")");
  const result = await response.json();
  const membership = (result.data || []).find(item => String(item.group?.id) === GROUP_ID);
  if (!membership) return null;
  return {name: membership.role?.name || "Member", rank: Number(membership.role?.rank || 0)};
}
async function handle(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/auth/") && !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return json({error:"Server setup incomplete: SESSION_SECRET must be configured."},503);

  if (url.pathname === "/auth/login" && request.method === "GET") {
    if (!env.ROBLOX_CLIENT_ID || !env.ROBLOX_CLIENT_SECRET || !env.ROBLOX_REDIRECT_URI) {
      return json({error:"Roblox OAuth is not configured yet. Add the required Worker secrets and redirect URL."},503);
    }
    const verifier = randomToken(48);
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const state = randomToken(32);
    const signedState = await seal({state,verifier,created:Date.now()},env.SESSION_SECRET);
    const authorize = new URL(OAUTH_BASE + "/v1/authorize");
    authorize.search = new URLSearchParams({
      client_id:env.ROBLOX_CLIENT_ID,
      redirect_uri:env.ROBLOX_REDIRECT_URI,
      scope:"openid profile",
      response_type:"code",
      state,
      code_challenge:challenge,
      code_challenge_method:"S256"
    }).toString();
    return redirect(authorize.toString(),{"Set-Cookie":setCookie(STATE_COOKIE,signedState,600)});
  }

  if (url.pathname === "/auth/callback" && request.method === "GET") {
    const saved = await unseal(cookie(request,STATE_COOKIE),env.SESSION_SECRET);
    const returnedState = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (!saved || !returnedState || returnedState !== saved.state || Date.now()-saved.created > 600000 || !code) {
      return redirect("/?login=failed",{"Set-Cookie":clearCookie(STATE_COOKIE)});
    }
    try {
      const tokenResponse = await fetch(OAUTH_BASE + "/v1/token",{
        method:"POST",
        headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
        body:new URLSearchParams({
          grant_type:"authorization_code",
          code,
          client_id:env.ROBLOX_CLIENT_ID,
          client_secret:env.ROBLOX_CLIENT_SECRET,
          redirect_uri:env.ROBLOX_REDIRECT_URI,
          code_verifier:saved.verifier
        })
      });
      if (!tokenResponse.ok) throw new Error("Roblox token exchange failed");
      const tokens = await tokenResponse.json();
      const profileResponse = await fetch(OAUTH_BASE + "/v1/userinfo",{headers:{Authorization:"Bearer "+tokens.access_token,Accept:"application/json"}});
      if (!profileResponse.ok) throw new Error("Roblox profile lookup failed");
      const profile = await profileResponse.json();
      if (!profile.sub) throw new Error("Roblox did not return a user ID");
      const role = await getGroupRole(profile.sub);
      if (!role || role.rank < 3) return redirect("/?access=denied",{"Set-Cookie":clearCookie(STATE_COOKIE)});
      const session = await seal({
        userId:String(profile.sub),
        username:profile.preferred_username || profile.nickname || profile.name || "Roblox user",
        displayName:profile.name || profile.nickname || profile.preferred_username || "Roblox user",
        profile:profile.profile || "https://www.roblox.com/users/"+profile.sub+"/profile",
        roleName:role.name,
        rank:role.rank,
        issuedAt:Date.now(),
        expiresAt:Date.now()+SESSION_SECONDS*1000
      },env.SESSION_SECRET);
      return redirect("/",{"Set-Cookie":[setCookie(COOKIE,session,SESSION_SECONDS),clearCookie(STATE_COOKIE)]});
    } catch (error) {
      return redirect("/?login=failed",{"Set-Cookie":clearCookie(STATE_COOKIE)});
    }
  }

  if (url.pathname === "/api/me" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({authenticated:false});
    return json({authenticated:true,user:{
      userId:session.userId,username:session.username,displayName:session.displayName,
      profile:session.profile,roleName:session.roleName,rank:session.rank,
      isStaff:session.rank >= 3
    }});
  }

  if (url.pathname === "/auth/logout" && request.method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin !== url.origin) return json({error:"Invalid request origin."},403);
    return json({ok:true},{"Set-Cookie":clearCookie(COOKIE)});
  }

  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return json({error:"Not found"},404);
  return env.ASSETS.fetch(request);
}
export default {fetch:handle};