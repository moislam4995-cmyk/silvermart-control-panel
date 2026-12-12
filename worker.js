const GROUP_ID = "701042857";
const COOKIE = "__Host-silvermart_session";
const CHALLENGE_COOKIE = "__Host-silvermart_challenge";
const SESSION_SECONDS = 8 * 60 * 60;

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
  return b64url(crypto.getRandomValues(new Uint8Array(length)));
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
async function getGroupRole(userId) {
  const response = await fetch("https://groups.roblox.com/v2/users/" + encodeURIComponent(userId) + "/groups/roles", {headers:{"Accept":"application/json"}});
  if (!response.ok) throw new Error("Roblox group lookup failed");
  const result = await response.json();
  const membership = (result.data || []).find(item => String(item.group?.id) === GROUP_ID);
  if (!membership) return null;
  return {name: membership.role?.name || "Member", rank: Number(membership.role?.rank || 0)};
}
async function lookupUsername(username) {
  const response = await fetch("https://users.roblox.com/v1/usernames/users", {
    method:"POST", headers:{"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({usernames:[username],excludeBannedUsers:true})
  });
  if (!response.ok) throw new Error("Roblox username lookup failed");
  const data = await response.json();
  return data.data?.[0] || null;
}
function sameOrigin(request, url) {
  return request.headers.get("Origin") === url.origin;
}
async function handle(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/") && !url.pathname.startsWith("/auth/")) return env.ASSETS.fetch(request);
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return json({error:"Server setup incomplete. An administrator must configure SESSION_SECRET (at least 32 characters) in Cloudflare."},503);

  if (url.pathname === "/api/verification/start" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    try {
      const body = await request.json();
      const username = String(body.username || "").trim();
      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return json({error:"Enter a valid Roblox username."},400);
      const user = await lookupUsername(username);
      if (!user) return json({error:"We couldn't find that Roblox username. Check the spelling and try again."},404);
      const role = await getGroupRole(user.id);
      if (!role || role.rank < 3) return json({error:"This account is not eligible. You must be in Silvermart at Trainee rank or above."},403);
      const code = "SILVERMART-" + randomToken(6).toUpperCase().replace(/[-_]/g,"").slice(0,8);
      const challenge = await seal({userId:String(user.id),username:user.name,code,expiresAt:Date.now()+10*60*1000},env.SESSION_SECRET);
      return json({ok:true,username:user.name,userId:String(user.id),code,expiresInMinutes:10},200,{"Set-Cookie":setCookie(CHALLENGE_COOKIE,challenge,600)});
    } catch {
      return json({error:"Roblox could not be reached. Please wait a moment and try again."},502);
    }
  }

  if (url.pathname === "/api/verification/confirm" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const challenge = await unseal(cookie(request,CHALLENGE_COOKIE),env.SESSION_SECRET);
    if (!challenge || challenge.expiresAt < Date.now()) return json({error:"Your verification code has expired. Start again to get a new one."},400,{"Set-Cookie":clearCookie(CHALLENGE_COOKIE)});
    try {
      if (!env.ROBLOX_API_KEY) return json({error:"Server setup incomplete. Roblox profile verification is not configured."},503);
      let profile = null;
      const profileUrl = "https://apis.roblox.com/cloud/v2/users/" + encodeURIComponent(challenge.userId);
      const profileResponse = await fetch(profileUrl, {
        headers:{"Accept":"application/json","x-api-key":env.ROBLOX_API_KEY,"Cache-Control":"no-cache"}
      });
      if (!profileResponse.ok) {
        const status = profileResponse.status;
        return json({error: status === 401 || status === 403
          ? "Roblox profile access was denied. Please check the API key permissions in Cloudflare and Roblox Creator Dashboard."
          : "Roblox profile information could not be retrieved right now. Please try again."},502);
      }
      profile = await profileResponse.json();
      const verificationToken = String(challenge.code).split("-").pop().toUpperCase();
      const about = typeof profile.about === "string" ? profile.about : "";
      const description = (about || (typeof profile.description === "string" ? profile.description : "")).toUpperCase().replace(/\\s/g,"");
      if (!description.includes(verificationToken)) {
        return json({error: description.length
          ? "We found your Roblox profile, but the verification code wasn't in its visible About section. Check that Bio visibility allows this profile to be read, save the About text, and try again."
          : "Roblox did not return an About section for this account. Check Bio visibility is set to Everyone, save your profile, and try again."},400);
      }
      const role = await getGroupRole(challenge.userId);
      if (!role || role.rank < 3) return json({error:"This account no longer meets Silvermart access requirements."},403,{"Set-Cookie":clearCookie(CHALLENGE_COOKIE)});
      const session = await seal({
        userId:challenge.userId,username:challenge.username,displayName:profile.displayName || challenge.username,
        profile:"https://www.roblox.com/users/"+challenge.userId+"/profile",
        roleName:role.name,rank:role.rank,issuedAt:Date.now(),expiresAt:Date.now()+SESSION_SECONDS*1000
      },env.SESSION_SECRET);
      return json({ok:true,user:{username:challenge.username,displayName:profile.displayName || challenge.username,roleName:role.name,rank:role.rank}},
        200,{"Set-Cookie":setCookie(COOKIE,session,SESSION_SECONDS)});
    } catch {
      return json({error:"We couldn't check your Roblox profile right now. Please try again."},502);
    }
  }

  if (url.pathname === "/api/members" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in to view Silvermart members."},401);
    const requestedCursor = url.searchParams.get("cursor") || "";
    if (requestedCursor.length > 2048) return json({error:"Invalid page cursor."},400);
    try {
      const endpoint = new URL("https://groups.roblox.com/v1/groups/" + GROUP_ID + "/users");
      endpoint.searchParams.set("limit","100");
      endpoint.searchParams.set("sortOrder","Asc");
      if (requestedCursor) endpoint.searchParams.set("cursor",requestedCursor);
      const response = await fetch(endpoint.toString(),{headers:{"Accept":"application/json"}});
      if (!response.ok) return json({error:"Roblox could not load the Silvermart member list. Please try again."},502);
      const result = await response.json();
      const members = (result.data || []).map(item => ({
        userId:item.user?.userId,
        username:item.user?.username || "Unknown",
        displayName:item.user?.displayName || item.user?.username || "Unknown",
        roleName:item.role?.name || "Unknown",
        rank:Number(item.role?.rank || 0)
      }));
      return json({members,nextCursor:result.nextPageCursor || null});
    } catch {
      return json({error:"We couldn't reach Roblox to load members. Please try again."},502);
    }
  }

  if (url.pathname === "/api/me" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({authenticated:false});
    return json({authenticated:true,user:{
      userId:session.userId,username:session.username,displayName:session.displayName,
      profile:session.profile,roleName:session.roleName,rank:session.rank,isStaff:session.rank >= 3,canRank:session.rank >= 151
    }});
  }

  if (url.pathname === "/auth/logout" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    return json({ok:true},{"Set-Cookie":[clearCookie(COOKIE),clearCookie(CHALLENGE_COOKIE)]});
  }
  return json({error:"Not found"},404);
}
export default {fetch:handle};
