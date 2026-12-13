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

const DEFAULT_PERMISSION_RANKS = {"ranking_view":51,"ranking_request":51,"ranking_decide":151,"moderation_view":51,"moderation_create":51,"moderation_resolve":151,"sessions_manage":101,"sessions_delete":240,"shifts_manage":101};
async function getPermissionRanks(env) { const ranks={...DEFAULT_PERMISSION_RANKS}; if(!env.DB)return ranks; try{const rows=await env.DB.prepare("SELECT permission_key,min_rank FROM access_permissions").all();for(const row of rows.results||[])if(Object.prototype.hasOwnProperty.call(ranks,row.permission_key))ranks[row.permission_key]=Number(row.min_rank);}catch{} return ranks; }
async function meetsPermission(env,key,rank){const ranks=await getPermissionRanks(env);return Number(rank)>=Number(ranks[key]??DEFAULT_PERMISSION_RANKS[key]);}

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

async function sendModerationDiscordLog(env, title, fields, color=0x5865F2) {
  const webhook = env.MODERATION_DISCORD_WEBHOOK_URL;
  if (!webhook) return false;
  try {
    const parsed = new URL(webhook);
    if (parsed.protocol !== "https:" || !["discord.com","discordapp.com"].includes(parsed.hostname) || !parsed.pathname.startsWith("/api/webhooks/")) return false;
    const response = await fetch(webhook, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        username:"Silvermart Moderation Logs",
        allowed_mentions:{parse:[]},
        embeds:[{title, color, fields:fields.map(field=>({name:String(field.name).slice(0,256),value:String(field.value||"—").slice(0,1024),inline:!!field.inline})),timestamp:new Date().toISOString(),footer:{text:"Silvermart Control Panel · Internal moderation record"}}]
      })
    });
    return response.ok;
  } catch (error) {
    console.error("Moderation Discord webhook delivery failed:", error);
    return false;
  }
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



  if (url.pathname === "/api/quotas" && request.method === "GET") {
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if(!session||session.expiresAt<Date.now())return json({error:"Please sign in to view staff quotas."},401);
    if(!env.DB)return json({error:"Playtime database is not connected. Run quotas-schema.sql in D1."},503);
    try{
      const since=new Date(Date.now()-7*24*60*60*1000).toISOString();
      const totals=await env.DB.prepare("SELECT user_id,SUM(seconds) AS seconds FROM staff_playtime WHERE recorded_at>=? GROUP BY user_id").bind(since).all();
      const secondsMap=new Map((totals.results||[]).map(row=>[String(row.user_id),Number(row.seconds||0)]));
      const members=[];let cursor="";
      for(let page=0;page<10;page++){
        const endpoint=new URL("https://groups.roblox.com/v1/groups/"+GROUP_ID+"/users");endpoint.searchParams.set("limit","100");endpoint.searchParams.set("sortOrder","Asc");if(cursor)endpoint.searchParams.set("cursor",cursor);
        const response=await fetch(endpoint.toString(),{headers:{"Accept":"application/json"}});
        if(!response.ok)return json({error:"Roblox could not load Silvermart members for quota tracking."},502);
        const result=await response.json();
        for(const item of result.data||[]){const rank=Number(item.role?.rank||0);if(rank>=101){const userId=String(item.user?.userId||"");members.push({userId,username:item.user?.username||"Unknown",roleName:item.role?.name||"Unknown",rank,seconds:secondsMap.get(userId)||0})}}
        cursor=result.nextPageCursor||"";if(!cursor)break;
      }
      return json({members,periodDays:7,targetSeconds:1200});
    }catch(error){return json({error:error.message||"Could not load weekly playtime records."},503)}
  }
  if(url.pathname==="/api/game/playtime"&&request.method==="POST"){
    if(!env.SILVERMART_GAME_API_KEY)return json({error:"Game reporting is not configured."},503);
    const auth=request.headers.get("Authorization")||"";
    if(auth!=="Bearer "+env.SILVERMART_GAME_API_KEY)return json({error:"Unauthorised game server."},401);
    if(!env.DB)return json({error:"Playtime database is not connected."},503);
    try{
      const body=await request.json(),userId=String(body.userId||""),eventId=String(body.eventId||""),seconds=Number(body.seconds),placeId=String(body.placeId||"");
      if(!/^\\d{1,20}$/.test(userId)||!/^[-A-Za-z0-9_:]{8,100}$/.test(eventId)||!Number.isInteger(seconds)||seconds<1||seconds>300||placeId!=="129013654859046")return json({error:"Invalid playtime event."},400);
      const role=await getGroupRole(userId);
      if(!role||role.rank<101)return json({ok:true,ignored:true});
      await env.DB.prepare("INSERT OR IGNORE INTO staff_playtime (event_id,user_id,seconds,place_id,recorded_at) VALUES (?,?,?,?,?)").bind(eventId,userId,seconds,placeId,new Date().toISOString()).run();
      return json({ok:true});
    }catch(error){return json({error:error.message||"Could not record game playtime."},503)}
  }

    if (url.pathname === "/api/qualifications" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in to view training qualifications."},401);
    if (!env.DB) return json({error:"Training database is not connected."},503);
    try {
      const rows = await env.DB.prepare("SELECT a.trainee_user_id,a.trainee_username,a.attendance,a.result,a.updated_at,a.recorded_by_username,s.id AS session_id,s.title,s.track,s.start_at,s.status AS session_status FROM training_attendance a INNER JOIN training_sessions s ON s.id=a.session_id ORDER BY a.updated_at DESC LIMIT 500").all();
      return json({records:rows.results||[]});
    } catch { return json({error:"Training records are not set up. Check that the sessions and attendance tables have been created."},503); }
  }

  if (url.pathname === "/api/shifts" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in to view staff shifts."},401);
    if (!env.DB) return json({error:"Shift database is not connected. Run shifts-schema.sql in D1."},503);
    try {
      const rows = await env.DB.prepare("SELECT * FROM staff_shifts ORDER BY scheduled_at DESC LIMIT 200").all();
      return json({shifts:rows.results||[]});
    } catch { return json({error:"Shift tables are not set up. Run shifts-schema.sql in your D1 database."},503); }
  }
  if (url.pathname === "/api/shifts" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"shifts_manage",role.rank)))return json({error:"Your rank cannot schedule staff shifts."},403);
      if (!env.DB) return json({error:"Shift database is not connected. Run shifts-schema.sql in D1."},503);
      const body = await request.json();
      const title=String(body.title||"").trim().slice(0,70), scheduledAt=String(body.scheduledAt||"");
      const hostUsername=String(body.hostUsername||session.username).trim(), cohostUsername=String(body.cohostUsername||"").trim();
      const notes=String(body.notes||"").trim().slice(0,500), date=new Date(scheduledAt);
      if(!title) return json({error:"Enter a shift name."},400);
      if(!scheduledAt||!Number.isFinite(date.getTime())||date.getTime()<Date.now()-60000) return json({error:"Choose a valid future date and time."},400);
      if(!/^[A-Za-z0-9_]{3,20}$/.test(hostUsername)|| (cohostUsername&&!/^[A-Za-z0-9_]{3,20}$/.test(cohostUsername))) return json({error:"Enter valid Roblox usernames for the host and co-host."},400);
      const host=await lookupUsername(hostUsername);
      if(!host) return json({error:"The host Roblox username could not be found."},404);
      const hostRole=await getGroupRole(host.id);
      if(!hostRole||hostRole.rank<3) return json({error:"The selected host must be a Silvermart member."},400);
      let cohost=null;
      if(cohostUsername){
        cohost=await lookupUsername(cohostUsername);
        if(!cohost) return json({error:"The co-host Roblox username could not be found."},404);
        const cohostRole=await getGroupRole(cohost.id);
        if(!cohostRole||cohostRole.rank<3) return json({error:"The selected co-host must be a Silvermart member."},400);
        if(String(cohost.id)===String(host.id)) return json({error:"Host and co-host must be different people."},400);
      }
      const id=randomToken(18),now=new Date().toISOString();
      await env.DB.prepare("INSERT INTO staff_shifts (id,title,scheduled_at,host_user_id,host_username,cohost_user_id,cohost_username,status,notes,created_by_user_id,created_by_username,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id,title,date.toISOString(),String(host.id),host.name,cohost?String(cohost.id):null,cohost?cohost.name:null,"scheduled",notes,session.userId,session.username,now).run();
      await env.DB.prepare("INSERT INTO staff_shift_activity (id,shift_id,event,details,actor_user_id,actor_username,actor_role,created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(randomToken(18),id,"shift_created","Scheduled shift; host: "+host.name+(cohost?"; co-host: "+cohost.name:"")+".",session.userId,session.username,role.name,now).run();
      return json({ok:true,id});
    } catch(error){return json({error:error.message||"Could not schedule the shift."},503);}
  }
  const shiftActivityMatch=url.pathname.match(/^\/api\/shifts\/([A-Za-z0-9_-]+)\/activity$/);
  if(shiftActivityMatch&&request.method==="GET"){
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if(!session||session.expiresAt<Date.now())return json({error:"Please sign in."},401);
    if(!env.DB)return json({error:"Shift database is not connected."},503);
    try{
      const rows=await env.DB.prepare("SELECT event,details,actor_username,actor_role,created_at FROM staff_shift_activity WHERE shift_id=? ORDER BY created_at DESC LIMIT 50").bind(shiftActivityMatch[1]).all();
      return json({activity:rows.results||[]});
    }catch{return json({error:"Shift activity table is not set up. Run shifts-schema.sql."},503);}
  }
  const shiftAttendanceMatch=url.pathname.match(/^\/api\/shifts\/([A-Za-z0-9_-]+)\/attendance$/);
  if(shiftAttendanceMatch&&request.method==="GET"){
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if(!session||session.expiresAt<Date.now())return json({error:"Please sign in."},401);
    if(!env.DB)return json({error:"Shift database is not connected."},503);
    try{
      const rows=await env.DB.prepare("SELECT * FROM staff_shift_attendance WHERE shift_id=? ORDER BY updated_at DESC").bind(shiftAttendanceMatch[1]).all();
      return json({attendance:rows.results||[]});
    }catch{return json({error:"Shift attendance table is not set up. Run shifts-schema.sql."},503);}
  }
  if(shiftAttendanceMatch&&request.method==="POST"){
    if(!sameOrigin(request,url))return json({error:"Invalid request origin."},403);
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if(!session||session.expiresAt<Date.now())return json({error:"Please sign in."},401);
    try{
      const role=await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"shifts_manage",role.rank)))return json({error:"Your rank cannot record shift attendance."},403);
      if(!env.DB)return json({error:"Shift database is not connected."},503);
      const shift=await env.DB.prepare("SELECT id FROM staff_shifts WHERE id=?").bind(shiftAttendanceMatch[1]).first();
      if(!shift)return json({error:"Shift not found."},404);
      const body=await request.json(),username=String(body.username||"").trim(),attendance=String(body.attendance||"");
      if(!/^[A-Za-z0-9_]{3,20}$/.test(username))return json({error:"Enter a valid Roblox username."},400);
      if(!["present","absent"].includes(attendance))return json({error:"Choose present or absent."},400);
      const user=await lookupUsername(username);if(!user)return json({error:"Roblox username not found."},404);
      const memberRole=await getGroupRole(user.id);if(!memberRole||memberRole.rank<3)return json({error:"That account is not a Silvermart staff member."},404);
      const now=new Date().toISOString();
      await env.DB.prepare("INSERT INTO staff_shift_attendance (id,shift_id,staff_user_id,staff_username,attendance,recorded_by_user_id,recorded_by_username,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(shift_id,staff_user_id) DO UPDATE SET staff_username=excluded.staff_username,attendance=excluded.attendance,recorded_by_user_id=excluded.recorded_by_user_id,recorded_by_username=excluded.recorded_by_username,updated_at=excluded.updated_at")
        .bind(randomToken(18),shiftAttendanceMatch[1],String(user.id),user.name,attendance,session.userId,session.username,now,now).run();
      await env.DB.prepare("INSERT INTO staff_shift_activity (id,shift_id,event,details,actor_user_id,actor_username,actor_role,created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(randomToken(18),shiftAttendanceMatch[1],"attendance","Marked "+user.name+" as "+attendance+".",session.userId,session.username,role.name,now).run();
      return json({ok:true,username:user.name});
    }catch(error){return json({error:error.message||"Could not save shift attendance."},503);}
  }
  const shiftStatusMatch=url.pathname.match(/^\/api\/shifts\/([A-Za-z0-9_-]+)\/status$/);
  if(shiftStatusMatch&&request.method==="POST"){
    if(!sameOrigin(request,url))return json({error:"Invalid request origin."},403);
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if(!session||session.expiresAt<Date.now())return json({error:"Please sign in."},401);
    try{
      const role=await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"shifts_manage",role.rank)))return json({error:"Your rank cannot manage staff shifts."},403);
      if(!env.DB)return json({error:"Shift database is not connected."},503);
      const body=await request.json(),status=String(body.status||"");
      if(!["active","completed","cancelled"].includes(status))return json({error:"Choose a valid shift status."},400);
      const id=shiftStatusMatch[1],now=new Date().toISOString();
      const existing=await env.DB.prepare("SELECT status FROM staff_shifts WHERE id=?").bind(id).first();
      if(!existing)return json({error:"Shift not found."},404);
      if(!["scheduled","active"].includes(existing.status))return json({error:"This shift is already closed."},409);
      const startedAt=status==="active"?now:null,endedAt=["completed","cancelled"].includes(status)?now:null;
      const result=await env.DB.prepare("UPDATE staff_shifts SET status=?,started_at=COALESCE(started_at,?),ended_at=? WHERE id=? AND status IN ('scheduled','active')").bind(status,startedAt,endedAt,id).run();
      if(!result.meta?.changes)return json({error:"Shift status was already changed. Refresh and try again."},409);
      await env.DB.prepare("INSERT INTO staff_shift_activity (id,shift_id,event,details,actor_user_id,actor_username,actor_role,created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(randomToken(18),id,"shift_status","Changed shift status to "+status+".",session.userId,session.username,role.name,now).run();
      return json({ok:true,status});
    }catch(error){return json({error:error.message||"Could not update shift status."},503);}
  }

  const shiftDeleteMatch=url.pathname.match(/^\/api\/shifts\/([A-Za-z0-9_-]+)$/);
  if(shiftDeleteMatch&&request.method==="DELETE"){
    if(!sameOrigin(request,url))return json({error:"Invalid request origin."},403);
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if(!session||session.expiresAt<Date.now())return json({error:"Please sign in."},401);
    try{
      const role=await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"shifts_manage",role.rank)))return json({error:"Your rank cannot delete staff shifts."},403);
      if(!env.DB)return json({error:"Shift database is not connected."},503);
      const id=shiftDeleteMatch[1];
      const existing=await env.DB.prepare("SELECT id FROM staff_shifts WHERE id=?").bind(id).first();
      if(!existing)return json({error:"Shift not found."},404);
      await env.DB.prepare("DELETE FROM staff_shift_attendance WHERE shift_id=?").bind(id).run();
      await env.DB.prepare("DELETE FROM staff_shift_activity WHERE shift_id=?").bind(id).run();
      const deleted=await env.DB.prepare("DELETE FROM staff_shifts WHERE id=?").bind(id).run();
      if(!deleted.meta?.changes)return json({error:"Shift could not be deleted. Refresh and try again."},409);
      return json({ok:true});
    }catch(error){return json({error:error.message||"Could not delete the staff shift."},503);}
  }

  if (url.pathname === "/api/sessions" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in to view training sessions."},401);
    if (!env.DB) return json({error:"Training database is not connected. Add the sessions tables to the D1 database."},503);
    try {
      const result = await env.DB.prepare("SELECT * FROM training_sessions ORDER BY start_at DESC LIMIT 100").all();
      return json({sessions:result.results||[]});
    } catch (error) { return json({error:"Training sessions are not set up yet. Run the sessions-schema.sql file in your D1 console."},503); }
  }
  if (url.pathname === "/api/sessions" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"sessions_manage",role.rank)))return json({error:"Your rank cannot schedule training sessions."},403);
      if (!env.DB) return json({error:"Training database is not connected. Add the sessions tables to the D1 database."},503);
      const body = await request.json();
      const title = String(body.title||"").trim().slice(0,70), track = String(body.track||"");
      const startAt = String(body.startAt||""), assistant = String(body.assistantUsername||"").trim().slice(0,20), notes = String(body.notes||"").trim().slice(0,500);
      if (!title) return json({error:"Enter a training name."},400);
      if (!["Store Colleague","Security","Other"].includes(track)) return json({error:"Choose a valid training pathway."},400);
      const date = new Date(startAt);
      if (!startAt || !Number.isFinite(date.getTime()) || date.getTime() < Date.now()-60000) return json({error:"Choose a valid future date and time."},400);
      if (assistant && !/^[A-Za-z0-9_]{3,20}$/.test(assistant)) return json({error:"Enter a valid Roblox assistant username."},400);
      const id = randomToken(18), now = new Date().toISOString();
      await env.DB.prepare("INSERT INTO training_sessions (id,title,track,start_at,host_user_id,host_username,host_role,assistant_username,status,notes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(id,title,track,date.toISOString(),session.userId,session.username,role.name,assistant||null,"scheduled",notes,now).run();
      await env.DB.prepare("INSERT INTO training_session_activity (id,session_id,event,details,actor_user_id,actor_username,actor_role,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(randomToken(18),id,"session_created","Created the training session.",session.userId,session.username,role.name,now).run();
      return json({ok:true,id});
    } catch (error) { return json({error:error.message||"Could not schedule the session."},503); }
  }
  const sessionActivityMatch = url.pathname.match(/^\/api\/sessions\/([A-Za-z0-9_-]+)\/activity$/);
  if (sessionActivityMatch && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    if (!env.DB) return json({error:"Training database is not connected."},503);
    try {
      const rows = await env.DB.prepare("SELECT event,details,actor_username,actor_role,created_at FROM training_session_activity WHERE session_id=? ORDER BY created_at DESC LIMIT 50").bind(sessionActivityMatch[1]).all();
      return json({activity:rows.results||[]});
    } catch { return json({error:"Session activity table is not set up. Run session-activity-schema.sql in your D1 console."},503); }
  }
  const attendanceMatch = url.pathname.match(/^\/api\/sessions\/([A-Za-z0-9_-]+)\/attendance$/);
  if (attendanceMatch && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    if (!env.DB) return json({error:"Training database is not connected."},503);
    try {
      const rows = await env.DB.prepare("SELECT * FROM training_attendance WHERE session_id=? ORDER BY updated_at DESC").bind(attendanceMatch[1]).all();
      return json({attendance:rows.results||[]});
    } catch { return json({error:"Attendance table is not set up. Run attendance-schema.sql in your D1 console."},503); }
  }
  if (attendanceMatch && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"sessions_manage",role.rank)))return json({error:"Your rank cannot record attendance."},403);
      if (!env.DB) return json({error:"Training database is not connected."},503);
      const sessionRow = await env.DB.prepare("SELECT id FROM training_sessions WHERE id=?").bind(attendanceMatch[1]).first();
      if (!sessionRow) return json({error:"Training session not found."},404);
      const body = await request.json();
      const username = String(body.username||"").trim();
      const attendance = String(body.attendance||"");
      const result = String(body.result||"");
      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return json({error:"Enter a valid Roblox username."},400);
      if (!["present","absent"].includes(attendance)) return json({error:"Choose present or absent."},400);
      if (!["pending","passed","failed"].includes(result)) return json({error:"Choose pending, passed or failed."},400);
      const user = await lookupUsername(username);
      if (!user) return json({error:"Roblox username not found."},404);
      const memberRole = await getGroupRole(user.id);
      if (!memberRole) return json({error:"That account is not currently in Silvermart."},404);
      const now = new Date().toISOString();
      await env.DB.prepare("INSERT INTO training_attendance (id,session_id,trainee_user_id,trainee_username,attendance,result,notes,recorded_by_user_id,recorded_by_username,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(session_id,trainee_user_id) DO UPDATE SET trainee_username=excluded.trainee_username,attendance=excluded.attendance,result=excluded.result,recorded_by_user_id=excluded.recorded_by_user_id,recorded_by_username=excluded.recorded_by_username,updated_at=excluded.updated_at")
        .bind(randomToken(18),attendanceMatch[1],String(user.id),user.name,attendance,result,String(body.notes||"").trim().slice(0,300),session.userId,session.username,now,now).run();
      return json({ok:true,username:user.name});
    } catch (error) { return json({error:error.message||"Could not save attendance."},503); }
  }
  const sessionDeleteMatch = url.pathname.match(/^\/api\/sessions\/([A-Za-z0-9_-]+)$/);
  if (sessionDeleteMatch && request.method === "DELETE") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"sessions_delete",role.rank)))return json({error:"Your rank cannot delete training sessions."},403);
      if (!env.DB) return json({error:"Training database is not connected."},503);
      const id = sessionDeleteMatch[1];
      const existing = await env.DB.prepare("SELECT id FROM training_sessions WHERE id=?").bind(id).first();
      if (!existing) return json({error:"Training session not found."},404);
      await env.DB.prepare("DELETE FROM training_attendance WHERE session_id=?").bind(id).run();
      const deleted = await env.DB.prepare("DELETE FROM training_sessions WHERE id=?").bind(id).run();
      if (!deleted.meta?.changes) return json({error:"Training session could not be deleted. Refresh and try again."},409);
      return json({ok:true});
    } catch (error) { return json({error:error.message||"Could not delete the training session."},503); }
  }
  const serverStatusMatch = url.pathname.match(/^\/api\/sessions\/([A-Za-z0-9_-]+)\/server-status$/);
  if (serverStatusMatch && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"sessions_manage",role.rank)))return json({error:"Your rank cannot update training server status."},403);
      if (!env.DB) return json({error:"Training database is not connected."},503);
      const body = await request.json(), serverStatus = String(body.serverStatus||"");
      if (!["opened","locked","delayed"].includes(serverStatus)) return json({error:"Choose Server Opened, Server Locked or Delayed."},400);
      const id = serverStatusMatch[1];
      const result = await env.DB.prepare("UPDATE training_sessions SET server_status=? WHERE id=?").bind(serverStatus,id).run();
      if (!result.meta?.changes) return json({error:"Training session not found."},404);
      const actorRole = await getGroupRole(session.userId);
      await env.DB.prepare("INSERT INTO training_session_activity (id,session_id,event,details,actor_user_id,actor_username,actor_role,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(randomToken(18),id,"server_status","Changed server status to "+serverStatus+".",session.userId,session.username,actorRole?.name||"Staff",new Date().toISOString()).run();
      return json({ok:true,serverStatus});
    } catch (error) { return json({error:error.message||"Could not update server status. Check that the server_status database column has been added."},503); }
  }
  const sessionStatusMatch = url.pathname.match(/^\/api\/sessions\/([A-Za-z0-9_-]+)\/status$/);
  if (sessionStatusMatch && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"sessions_manage",role.rank)))return json({error:"Your rank cannot manage training sessions."},403);
      if (!env.DB) return json({error:"Training database is not connected."},503);
      const body = await request.json(), status = String(body.status||"");
      if (!["active","completed","cancelled"].includes(status)) return json({error:"Invalid session status."},400);
      const id = sessionStatusMatch[1];
      const result = await env.DB.prepare("UPDATE training_sessions SET status=? WHERE id=? AND status IN ('scheduled','active')").bind(status,id).run();
      if (!result.meta?.changes) return json({error:"Session not found or already closed."},404);
      await env.DB.prepare("INSERT INTO training_session_activity (id,session_id,event,details,actor_user_id,actor_username,actor_role,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(randomToken(18),id,"session_status","Changed session status to "+status+".",session.userId,session.username,role.name,new Date().toISOString()).run();
      return json({ok:true,status});
    } catch (error) { return json({error:error.message||"Could not update session status."},503); }
  }

  if (url.pathname === "/api/ranking/requests" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"ranking_view",role.rank)))return json({error:"Your rank cannot view ranking requests."},403);
      if (!env.DB) return json({error:"Ranking database is not connected yet. Connect a Cloudflare D1 database binding named DB."},503);
      const requests = await env.DB.prepare("SELECT * FROM ranking_requests ORDER BY created_at DESC LIMIT 100").all();
      const audit = await env.DB.prepare("SELECT * FROM ranking_audit ORDER BY created_at DESC LIMIT 100").all();
      return json({requests:requests.results||[],audit:audit.results||[]});
    } catch (error) { return json({error:error.message||"Could not load ranking records."},503); }
  }
  if (url.pathname === "/api/ranking/requests" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if (!role || !(await meetsPermission(env,"ranking_request",role.rank))) return json({error:"Your rank cannot submit ranking requests."},403);
      if (!env.DB) return json({error:"Ranking database is not connected yet. Connect a Cloudflare D1 database binding named DB."},503);
      const body = await request.json(), targetUserId = String(body.targetUserId||"").trim(), targetRank = Number(body.targetRank);
      if (!/^\d{1,20}$/.test(targetUserId)) return json({error:"Select a valid group member."},400);
      const rankNames = {255:"Chief Executive Officer",254:"Managing Director",253:"Chief Operations Officer",252:"Chief Communications Officer",251:"Chief Corporate Officer",250:"Chief Staffing Officer",249:"Operations Director",248:"Board of Directors",202:"Lead Developer",201:"Developer",200:"Automation",151:"Human Resources Officer",150:"Public Relations Officer",104:"Store Manager",103:"Lead Manager",102:"Senior Manager",101:"Junior Manager",100:"Manager Intern",54:"Lead Supervisor",53:"Senior Supervisor",52:"Store Supervisor",51:"Junior Supervisor",50:"Supervisor Intern",17:"Lead Store Colleague",16:"Lead Security",15:"Senior Store Colleague",14:"Senior Security",13:"Store Colleague",12:"Security",11:"Junior Store Colleague",10:"Junior Security",3:"Trainee",2:"Noted Customer",1:"Customer"};
      if (!Object.prototype.hasOwnProperty.call(rankNames,targetRank)) return json({error:"Choose a rank from the planned Silvermart rank list."},400);
      const targetRole = await getGroupRole(targetUserId);
      if (!targetRole) return json({error:"That user is not currently in Silvermart."},404);
      const targetName = String(body.targetUsername||"").trim().slice(0,20);
      if (!targetName) return json({error:"Member username is missing. Reload the member list and try again."},400);
      const id = randomToken(18), now = new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO ranking_requests (id,target_user_id,target_username,current_role,current_rank,target_role,target_rank,requester_user_id,requester_username,requester_role,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,targetUserId,targetName,targetRole.name,targetRole.rank,rankNames[targetRank],targetRank,session.userId,session.username,role.name,"pending",now),
        env.DB.prepare("INSERT INTO ranking_audit (request_id,event,actor_user_id,actor_username,details,created_at) VALUES (?,?,?,?,?,?)").bind(id,"submitted",session.userId,session.username,"Requested "+targetName+" → "+rankNames[targetRank]+" (planned rank "+targetRank+").",now)
      ]);
      return json({ok:true,id});
    } catch (error) { return json({error:error.message||"Could not submit ranking request."},503); }
  }
  const decisionMatch = url.pathname.match(/^\/api\/ranking\/requests\/([A-Za-z0-9_-]+)\/decision$/);
  if (decisionMatch && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"ranking_decide",role.rank)))return json({error:"Your rank cannot decide ranking requests."},403);
      if (!env.DB) return json({error:"Ranking database is not connected yet. Connect a Cloudflare D1 database binding named DB."},503);
      const body = await request.json(), decision = String(body.decision||"");
      if (!["approved","rejected"].includes(decision)) return json({error:"Choose approve or reject."},400);
      const id = decisionMatch[1], now = new Date().toISOString();
      const existing = await env.DB.prepare("SELECT * FROM ranking_requests WHERE id=?").bind(id).first();
      if (!existing) return json({error:"Ranking request not found."},404);
      if (existing.status !== "pending") return json({error:"This request has already been decided."},409);
      if (existing.requester_user_id === session.userId) return json({error:"You cannot decide your own request. Ask another HR member."},403);
      const update = await env.DB.prepare("UPDATE ranking_requests SET status=?,decided_at=?,decided_by_user_id=?,decided_by_username=?,decided_by_role=? WHERE id=? AND status='pending'").bind(decision,now,session.userId,session.username,role.name,id).run();
      if (!update.meta?.changes) return json({error:"This request was already decided. Refresh the list."},409);
      await env.DB.prepare("INSERT INTO ranking_audit (request_id,event,actor_user_id,actor_username,details,created_at) VALUES (?,?,?,?,?,?)").bind(id,decision,session.userId,session.username,decision+" request for "+existing.target_username+" → "+existing.target_role+".",now).run();
      return json({ok:true,status:decision});
    } catch (error) { return json({error:error.message||"Could not record the decision."},503); }
  }


  if (url.pathname === "/api/moderation" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in to view moderation records."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"moderation_view",role.rank)))return json({error:"Your rank cannot view moderation records."},403);
      if (!env.DB) return json({error:"Moderation database is not connected. Run moderation-schema.sql in D1."},503);
      const rows = await env.DB.prepare("SELECT * FROM moderation_cases ORDER BY created_at DESC LIMIT 300").all();
      const policy=await getPermissionRanks(env); return json({cases:rows.results||[],canResolve:role.rank>=policy.moderation_resolve});
    } catch (error) { return json({error:error.message||"Could not load moderation records."},503); }
  }
  if (url.pathname === "/api/moderation" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in."},401);
    try {
      const role = await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"moderation_create",role.rank)))return json({error:"Your rank cannot create moderation records."},403);
      if (!env.DB) return json({error:"Moderation database is not connected. Run moderation-schema.sql in D1."},503);
      const body = await request.json();
      const username=String(body.username||"").trim(), action=String(body.action||""), reason=String(body.reason||"").trim().slice(0,1000);
      const evidence=String(body.evidenceUrl||"").trim().slice(0,500);
      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return json({error:"Enter a valid Roblox username."},400);
      if (!["note","warning","suspension","termination"].includes(action)) return json({error:"Choose a valid moderation action."},400);
      if (reason.length < 5) return json({error:"Enter a reason of at least 5 characters."},400);
      if (evidence) { try { const parsed=new URL(evidence); if (!["http:","https:"].includes(parsed.protocol)) throw new Error(); } catch { return json({error:"Evidence must be a valid HTTPS or HTTP link."},400); } }
      const target=await lookupUsername(username);
      if (!target) return json({error:"That Roblox username could not be found."},404);
      if (String(target.id)===String(session.userId)) return json({error:"You cannot create a moderation case against yourself."},400);
      const targetRole=await getGroupRole(target.id);
      if (!targetRole) return json({error:"The selected user is not a current Silvermart group member."},400);
      const now=new Date().toISOString(),id=randomToken(18);
      await env.DB.prepare("INSERT INTO moderation_cases (id,target_user_id,target_username,action,reason,evidence_url,status,created_by_user_id,created_by_username,created_by_role,created_at) VALUES (?,?,?,?,?,?, 'open',?,?,?,?)")
        .bind(id,String(target.id),target.name,action,reason,evidence||null,session.userId,session.username,role.name,now).run();
      await sendModerationDiscordLog(env,"New moderation case",[
        {name:"Case ID",value:id,inline:false},
        {name:"Staff member",value:target.name+" (ID "+target.id+")",inline:true},
        {name:"Action",value:action.toUpperCase(),inline:true},
        {name:"Reason",value:reason},
        {name:"Evidence",value:evidence||"Not provided"},
        {name:"Recorded by",value:session.username+" · "+role.name+" (rank "+role.rank+")"}
      ],action==="termination"?0xED4245:action==="suspension"?0xE67E22:action==="warning"?0xF1C40F:0x5865F2);
      return json({ok:true,id});
    } catch (error) { return json({error:error.message||"Could not create moderation record."},503); }
  }
  const moderationResolveMatch=url.pathname.match(/^\/api\/moderation\/([A-Za-z0-9_-]+)\/resolve$/);
  if (moderationResolveMatch && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt<Date.now()) return json({error:"Please sign in."},401);
    try {
      const role=await getGroupRole(session.userId);
      if(!role||!(await meetsPermission(env,"moderation_resolve",role.rank)))return json({error:"Your rank cannot resolve moderation cases."},403);
      if (!env.DB) return json({error:"Moderation database is not connected."},503);
      const body=await request.json(),note=String(body.note||"").trim().slice(0,500),id=moderationResolveMatch[1];
      const existing=await env.DB.prepare("SELECT id,status,target_username,action,reason,evidence_url FROM moderation_cases WHERE id=?").bind(id).first();
      if (!existing) return json({error:"Moderation case not found."},404);
      if (existing.status!=="open") return json({error:"This case has already been resolved."},409);
      const now=new Date().toISOString();
      const result=await env.DB.prepare("UPDATE moderation_cases SET status='resolved',resolution_note=?,resolved_by_user_id=?,resolved_by_username=?,resolved_by_role=?,resolved_at=? WHERE id=? AND status='open'")
        .bind(note||null,session.userId,session.username,role.name,now,id).run();
      if (!result.meta?.changes) return json({error:"This case was already resolved. Refresh the list."},409);
      await sendModerationDiscordLog(env,"Moderation case resolved",[
        {name:"Case ID",value:id},
        {name:"Staff member",value:existing.target_username,inline:true},
        {name:"Action",value:String(existing.action||"").toUpperCase(),inline:true},
        {name:"Original reason",value:existing.reason||"—"},
        {name:"Resolution note",value:note||"No resolution note provided"},
        {name:"Resolved by",value:session.username+" · "+role.name+" (rank "+role.rank+")"}
      ],0x57F287);
      return json({ok:true});
    } catch (error) { return json({error:error.message||"Could not resolve moderation case."},503); }
  }

  if (url.pathname === "/api/logbook" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({error:"Please sign in to view the staff logbook."},401);
    if (!env.DB) return json({error:"Logbook database is not connected."},503);
    try {
      const [ranking,sessions,shifts] = await Promise.all([
        env.DB.prepare("SELECT event,details,actor_username,created_at FROM ranking_audit ORDER BY created_at DESC LIMIT 100").all(),
        env.DB.prepare("SELECT event,details,actor_username,actor_role,created_at FROM training_session_activity ORDER BY created_at DESC LIMIT 100").all(),
        env.DB.prepare("SELECT event,details,actor_username,actor_role,created_at FROM staff_shift_activity ORDER BY created_at DESC LIMIT 100").all()
      ]);
      const entries = [
        ...(ranking.results||[]).map(x=>({...x,category:"Ranking",actor_role:x.actor_role||"Management"})),
        ...(sessions.results||[]).map(x=>({...x,category:"Training"})),
        ...(shifts.results||[]).map(x=>({...x,category:"Shifts"}))
      ].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,200);
      return json({entries});
    } catch (error) { return json({error:error.message||"Could not load the management logbook."},503); }
  }


  if(url.pathname==="/api/permissions"&&request.method==="GET"){
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);if(!session||session.expiresAt<Date.now())return json({error:"Please sign in."},401);
    const role=await getGroupRole(session.userId);if(!role||role.rank<250)return json({error:"Settings are available only to ranks 250 and above."},403);
    if(!env.DB)return json({error:"Permissions database is not connected. Run permissions-schema.sql in D1."},503);
    return json({permissions:await getPermissionRanks(env),canManage:role.rank>=254});
  }
  if(url.pathname==="/api/permissions"&&request.method==="PUT"){
    if(!sameOrigin(request,url))return json({error:"Invalid request origin."},403);
    const session=await unseal(cookie(request,COOKIE),env.SESSION_SECRET);if(!session||session.expiresAt<Date.now())return json({error:"Please sign in."},401);
    const role=await getGroupRole(session.userId);if(!role||role.rank<254)return json({error:"Only ranks 254 and above can change permissions."},403);
    if(!env.DB)return json({error:"Permissions database is not connected. Run permissions-schema.sql in D1."},503);
    try{const body=await request.json(),values=body.permissions||{},keys=Object.keys(DEFAULT_PERMISSION_RANKS);if(!values||typeof values!=="object"||Array.isArray(values)||keys.some(k=>!Number.isInteger(Number(values[k]))||Number(values[k])<1||Number(values[k])>255))return json({error:"Set every minimum rank to a whole number from 1 to 255."},400);const now=new Date().toISOString();await env.DB.batch(keys.map(k=>env.DB.prepare("INSERT INTO access_permissions(permission_key,min_rank,updated_by_user_id,updated_by_username,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(permission_key) DO UPDATE SET min_rank=excluded.min_rank,updated_by_user_id=excluded.updated_by_user_id,updated_by_username=excluded.updated_by_username,updated_at=excluded.updated_at").bind(k,Number(values[k]),session.userId,session.username,now)));return json({ok:true,permissions:await getPermissionRanks(env)});}catch(error){return json({error:error.message||"Could not save permissions."},503);}
  }

  if (url.pathname === "/api/me" && request.method === "GET") {
    const session = await unseal(cookie(request,COOKIE),env.SESSION_SECRET);
    if (!session || session.expiresAt < Date.now()) return json({authenticated:false});
    const policy=await getPermissionRanks(env);
    return json({authenticated:true,user:{
      userId:session.userId,username:session.username,displayName:session.displayName,
      profile:session.profile,roleName:session.roleName,rank:session.rank,isStaff:session.rank >= 3,
      canRank:session.rank>=policy.ranking_request,canApproveRank:session.rank>=policy.ranking_decide,
      canViewModeration:session.rank>=policy.moderation_view,canCreateModeration:session.rank>=policy.moderation_create,
      canHostSessions:session.rank>=policy.sessions_manage,canDeleteSessions:session.rank>=policy.sessions_delete,
      canManageShifts:session.rank>=policy.shifts_manage,canViewSettings:session.rank>=250,canManagePermissions:session.rank>=254
    }});
  }

  if (url.pathname === "/auth/logout" && request.method === "POST") {
    if (!sameOrigin(request,url)) return json({error:"Invalid request origin."},403);
    return json({ok:true},{"Set-Cookie":[clearCookie(COOKIE),clearCookie(CHALLENGE_COOKIE)]});
  }
  return json({error:"Not found"},404);
}
export default {fetch:handle};
