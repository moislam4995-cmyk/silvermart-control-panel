const pages={overview:["Overview","Your Silvermart operations at a glance."],members:["Members","Search and review Silvermart group members."],sessions:["Training sessions","Schedule sessions, assign trainers and record trainee outcomes."],shifts:["Shifts","Manage store shifts, hosts and attendance."],activity:["Activity","Review staff activity reported by connected Roblox experiences."],ranking:["Ranking","Review promotion requests and ranking history."],moderation:["Moderation","Manage staff cases, warnings and moderation records."],logbook:["Logbook","Search the audit trail for staff and management actions."],reports:["Reports","Prepare operational and session reports."],integrations:["Integrations","Connect Roblox, Discord webhooks and Trello securely."],settings:["Settings","Configure roles, permissions and workspace preferences."]};
const nav=[...document.querySelectorAll("[data-page]")];
function show(page){const p=pages[page]||pages.overview;document.getElementById("heading").textContent=p[0];document.getElementById("crumb").textContent=p[0];document.getElementById("description").textContent=p[1];nav.forEach(a=>a.classList.toggle("active",a.dataset.page===page));const ids=[".welcome",".notice",".stats",".columns",".activity"];let box=document.getElementById("placeholder");if(page==="overview"){if(box)box.remove();ids.forEach(s=>document.querySelector(s).hidden=false)}else{ids.forEach(s=>document.querySelector(s).hidden=true);if(!box){box=document.createElement("div");box.id="placeholder";box.className="placeholder";document.querySelector(".content").insertBefore(box,document.querySelector("footer"))}box.innerHTML="<b>"+p[0]+"</b>"+p[1]+"<br><br>This section is included in the dashboard structure. Live records and actions will be enabled as the secure backend and Roblox connections are implemented."}document.getElementById("sidebar").classList.remove("open")}
nav.forEach(a=>a.addEventListener("click",e=>{e.preventDefault();const page=a.dataset.page;history.replaceState(null,"","#"+page);show(page)}));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>{history.replaceState(null,"","#"+b.dataset.go);show(b.dataset.go)}));
document.getElementById("menu").addEventListener("click",()=>document.getElementById("sidebar").classList.toggle("open"));
document.getElementById("create").addEventListener("click",()=>{history.replaceState(null,"","#sessions");show("sessions")});
const modal=document.getElementById("login-modal"), message=document.getElementById("login-message"), step=document.getElementById("verification-step");
function openLogin(){modal.hidden=false;message.textContent="";document.getElementById("roblox-username").focus()}
function closeLogin(){modal.hidden=true}
document.getElementById("login-link").addEventListener("click",e=>{e.preventDefault();openLogin()});
document.getElementById("close-login").addEventListener("click",closeLogin);
modal.addEventListener("click",e=>{if(e.target===modal)closeLogin()});
async function postJSON(path,body){const response=await fetch(path,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(body||{})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Something went wrong.");return data}
document.getElementById("username-form").addEventListener("submit",async e=>{
  e.preventDefault();message.textContent="Looking up your Roblox account…";
  const username=document.getElementById("roblox-username").value.trim();
  try{const data=await postJSON("/api/verification/start",{username});document.getElementById("verification-code").textContent=data.code;document.getElementById("profile-link").href="https://www.roblox.com/users/"+encodeURIComponent(data.userId||"")+"/profile";document.getElementById("profile-link").href="https://www.roblox.com/users/profile?username="+encodeURIComponent(data.username);step.hidden=false;message.textContent="Code created. It expires in 10 minutes."}
  catch(err){message.textContent=err.message}
});
document.getElementById("copy-code").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(document.getElementById("verification-code").textContent);message.textContent="Code copied."}catch{message.textContent="Select and copy the code above."}});
document.getElementById("confirm-verification").addEventListener("click",async()=>{
  message.textContent="Checking your Roblox profile…";
  try{await postJSON("/api/verification/confirm");closeLogin();step.hidden=true;document.getElementById("username-form").reset();await loadAccount()}
  catch(err){message.textContent=err.message}
});
async function loadAccount(){
  const login=document.getElementById("login-link"), signed=document.getElementById("signed-in"), avatar=document.getElementById("avatar"), logout=document.getElementById("logout"), notice=document.getElementById("setup-notice");
  try{const response=await fetch("/api/me",{credentials:"same-origin",headers:{Accept:"application/json"}});const data=await response.json();
    if(data.authenticated&&data.user){login.hidden=true;signed.hidden=false;logout.hidden=false;signed.textContent=data.user.displayName+" · "+data.user.roleName;avatar.textContent=(data.user.displayName||"SM").slice(0,2).toUpperCase();if(notice){notice.querySelector("b").textContent="Signed in successfully";notice.querySelector("p").textContent="Welcome, "+data.user.displayName+". Your Silvermart role is "+data.user.roleName+" (rank "+data.user.rank+")."}}
  }catch(error){console.warn("Account status unavailable",error)}
}
document.getElementById("logout").addEventListener("click",async()=>{await fetch("/auth/logout",{method:"POST",credentials:"same-origin"});location.reload()});
loadAccount();
