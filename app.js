const pages={overview:["Overview","Your Silvermart operations at a glance."],members:["Members","Search and review Silvermart group members."],sessions:["Training sessions","Schedule sessions, assign trainers and record trainee outcomes."],qualifications:["Training qualifications","Search trainee training history and review recorded outcomes."],shifts:["Shifts","Manage store shifts, hosts and attendance."],activity:["Activity","Review staff activity reported by connected Roblox experiences."],ranking:["Ranking","Review promotion requests and ranking history."],quotas:["Staff quotas","Track weekly shift attendance against staff targets."],moderation:["Moderation","Review and record staff moderation cases."],logbook:["Logbook","Search the audit trail for staff and management actions."],reports:["Reports","Prepare operational and session reports."],integrations:["Integrations","Connect Roblox, Discord webhooks and Trello securely."],settings:["Settings","Configure roles, permissions and workspace preferences."]};
const nav=[...document.querySelectorAll("[data-page]")];
let members=[],memberCursor=null,membersLoaded=false,currentUser=null;
const plannedRanks=[
[255,"Chief Executive Officer"],[254,"Managing Director"],[253,"Chief Operations Officer"],[252,"Chief Communications Officer"],[251,"Chief Corporate Officer"],[250,"Chief Staffing Officer"],[249,"Operations Director"],[248,"Board of Directors"],[202,"Lead Developer"],[201,"Developer"],[200,"Automation"],[151,"Human Resources Officer"],[150,"Public Relations Officer"],[104,"Store Manager"],[103,"Lead Manager"],[102,"Senior Manager"],[101,"Junior Manager"],[100,"Manager Intern"],[54,"Lead Supervisor"],[53,"Senior Supervisor"],[52,"Store Supervisor"],[51,"Junior Supervisor"],[50,"Supervisor Intern"],[17,"Lead Store Colleague"],[16,"Lead Security"],[15,"Senior Store Colleague"],[14,"Senior Security"],[13,"Store Colleague"],[12,"Security"],[11,"Junior Store Colleague"],[10,"Junior Security"],[3,"Trainee"],[2,"Noted Customer"],[1,"Customer"]
];
function show(page){
  if(page==="settings"&&(!currentUser||Number(currentUser.rank)<250)){page="overview";const denied=document.getElementById("settings-message");if(denied)denied.textContent="Settings are available only to Silvermart ranks 250 and above.";}
  const p=pages[page]||pages.overview;
  document.getElementById("heading").textContent=p[0];
  document.getElementById("crumb").textContent=p[0];
  document.getElementById("description").textContent=p[1];
  nav.forEach(a=>a.classList.toggle("active",a.dataset.page===page));
  const ids=[".notice",".stats",".columns",".activity"];
  let box=document.getElementById("placeholder");if(box)box.remove();
  document.getElementById("logbook-view").hidden=page!=="logbook";
  document.getElementById("settings-view").hidden=page!=="settings";
  document.getElementById("moderation-view").hidden=page!=="moderation";
  document.getElementById("ranking-view").hidden=page!=="ranking";
  document.getElementById("sessions-view").hidden=page!=="sessions";
  document.getElementById("shifts-view").hidden=page!=="shifts";
  document.getElementById("qualifications-view").hidden=page!=="qualifications";
  document.getElementById("quotas-view").hidden=page!=="quotas";
  if(page==="overview"){
    ids.forEach(s=>document.querySelector(s).hidden=false);
    document.getElementById("members-view").hidden=true;
    document.getElementById("create").hidden=false;
  }else{
    ids.forEach(s=>document.querySelector(s).hidden=true);
    document.getElementById("create").hidden=true;
    document.getElementById("members-view").hidden=page!=="members";
    if(page==="members"&&!membersLoaded)loadMembers(true);
    else if(page==="ranking")loadRankingWorkspace();
    else if(page==="sessions")loadSessions();
    else if(page==="shifts")loadShifts();
    else if(page==="qualifications")loadQualifications();
    else if(page==="quotas")loadQuotas();
    else if(page==="logbook")loadLogbook();
    else if(page==="moderation")loadModeration();
    else if(page==="settings")renderSettings();
    else{
      box=document.createElement("div");box.id="placeholder";box.className="placeholder";
      box.textContent=p[0]+" — "+p[1]+" This section will be enabled as its secure backend is implemented.";
      document.querySelector(".content").insertBefore(box,document.getElementById("ranking-view"));
    }
  }
  document.getElementById("sidebar").classList.remove("open");
}

function renderMembers(){
  const query=document.getElementById("member-search").value.trim().toLowerCase();
  const filtered=members.filter(m=>[m.username,m.displayName,m.roleName].some(v=>String(v||"").toLowerCase().includes(query)));
  const list=document.getElementById("member-list");list.replaceChildren();
  document.getElementById("member-count").textContent=query?filtered.length+" matches · "+members.length+" loaded":members.length+" members loaded";
  if(!filtered.length){const empty=document.createElement("div");empty.className="member-loading";empty.textContent=query?"No members match your search.":"No members were returned.";list.append(empty);return}
  filtered.forEach(m=>{
    const row=document.createElement("a");row.className="member-row";row.href="https://www.roblox.com/users/"+encodeURIComponent(m.userId)+"/profile";row.target="_blank";row.rel="noopener";
    const avatar=document.createElement("span");avatar.className="member-avatar";avatar.textContent=(m.displayName||m.username||"?").slice(0,1).toUpperCase();
    const identity=document.createElement("span");identity.className="member-identity";
    const display=document.createElement("b");display.textContent=m.displayName||m.username;
    const username=document.createElement("small");username.textContent="@"+m.username;
    identity.append(display,username);
    const rank=document.createElement("span");rank.className="member-rank";rank.textContent=m.roleName+" · "+m.rank;
    const arrow=document.createElement("span");arrow.className="member-arrow";arrow.textContent="↗";
    row.append(avatar,identity,rank,arrow);list.append(row);
  });
}
async function loadMembers(reset=false){
  const error=document.getElementById("members-error"),more=document.getElementById("load-more-members");
  error.textContent="";more.disabled=true;more.textContent="Loading…";
  if(reset){members=[];memberCursor=null;document.getElementById("member-list").textContent="Loading Silvermart members…"}
  try{
    const endpoint="/api/members"+(memberCursor?"?cursor="+encodeURIComponent(memberCursor):"");
    const response=await fetch(endpoint,{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load members.");
    members=members.concat(data.members||[]);memberCursor=data.nextCursor||null;membersLoaded=true;renderMembers();if(document.getElementById("ranking-view")&&!document.getElementById("ranking-view").hidden)renderRankingMembers();
    more.hidden=!memberCursor;
  }catch(err){error.textContent=err.message;more.hidden=true}
  finally{more.disabled=false;more.textContent="Load more members"}
}


async function loadSessionActivity(sessionId,target){
  target.textContent="Loading activity…";
  try{
    const response=await fetch("/api/sessions/"+encodeURIComponent(sessionId)+"/activity",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load session activity.");
    target.replaceChildren();
    if(!data.activity.length){target.textContent="No activity recorded yet.";return}
    data.activity.forEach(item=>{const line=document.createElement("div");line.className="ranking-audit-row";const title=document.createElement("b");title.textContent=item.event.replaceAll("_"," ").toUpperCase();const meta=document.createElement("small");meta.textContent=item.details+" · "+item.actor_username+" ("+item.actor_role+") · "+new Date(item.created_at).toLocaleString();line.append(title,meta);target.append(line)});
  }catch(error){target.textContent=error.message}
}
async function loadAttendance(sessionId, target){
  target.textContent="Loading attendance…";
  try{
    const response=await fetch("/api/sessions/"+encodeURIComponent(sessionId)+"/attendance",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load attendance.");
    target.replaceChildren();
    if(!data.attendance.length){target.textContent="No trainees recorded yet.";return}
    data.attendance.forEach(record=>{
      const line=document.createElement("div");line.className="ranking-audit-row";
      const name=document.createElement("b");name.textContent=record.trainee_username+" · "+record.attendance.toUpperCase()+" · "+record.result.toUpperCase();
      const meta=document.createElement("small");meta.textContent="Updated "+new Date(record.updated_at).toLocaleString()+" by "+record.recorded_by_username;
      line.append(name,meta);target.append(line);
    });
  }catch(error){target.textContent=error.message}
}
async function loadShiftAttendance(shiftId,target){
  target.textContent="Loading attendance…";
  try{
    const response=await fetch("/api/shifts/"+encodeURIComponent(shiftId)+"/attendance",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load shift attendance.");
    target.replaceChildren();
    if(!data.attendance.length){target.textContent="No staff attendance recorded yet.";return}
    data.attendance.forEach(item=>{const line=document.createElement("div");line.className="ranking-audit-row";const name=document.createElement("b");name.textContent=item.staff_username+" · "+item.attendance.toUpperCase();const meta=document.createElement("small");meta.textContent="Recorded by "+item.recorded_by_username+" · "+new Date(item.updated_at).toLocaleString();line.append(name,meta);target.append(line)});
  }catch(error){target.textContent=error.message}
}
async function loadShiftActivity(shiftId,target){
  target.textContent="Loading activity…";
  try{
    const response=await fetch("/api/shifts/"+encodeURIComponent(shiftId)+"/activity",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load shift activity.");
    target.replaceChildren();
    if(!data.activity.length){target.textContent="No shift activity yet.";return}
    data.activity.forEach(item=>{const line=document.createElement("div");line.className="ranking-audit-row";const name=document.createElement("b");name.textContent=item.event.replaceAll("_"," ").toUpperCase();const meta=document.createElement("small");meta.textContent=item.details+" · "+item.actor_username+" ("+item.actor_role+") · "+new Date(item.created_at).toLocaleString();line.append(name,meta);target.append(line)});
  }catch(error){target.textContent=error.message}
}
let shiftStatusFilter="all",shiftSearchTerm="";
async function loadShifts(){
  const box=document.getElementById("shifts-list"),form=document.getElementById("shift-form"),access=document.getElementById("shifts-access-denied");
  const canManage=!!(currentUser&&currentUser.canHostSessions);
  access.hidden=!!currentUser;
  form.querySelectorAll("input,textarea,button").forEach(el=>el.disabled=!canManage);
  if(currentUser&&document.getElementById("shift-host").value==="")document.getElementById("shift-host").value=currentUser.username||"";
  box.textContent="Loading staff shifts…";
  try{
    const response=await fetch("/api/shifts",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load staff shifts.");
    box.replaceChildren();
    if(!data.shifts.length){box.textContent="No staff shifts have been scheduled yet.";return}
    const shifts=data.shifts.filter(item=>(shiftStatusFilter==="all"||item.status===shiftStatusFilter)&&[item.title,item.host_username,item.cohost_username,item.notes].join(" ").toLowerCase().includes(shiftSearchTerm));
    if(!shifts.length){box.textContent="No shifts match these filters.";return}
    shifts.forEach(item=>{
      const row=document.createElement("div");row.className="ranking-record";
      const details=document.createElement("div");details.className="ranking-record-details";
      const title=document.createElement("b");title.textContent=item.title;
      const when=document.createElement("small");when.textContent=new Date(item.scheduled_at).toLocaleString()+" · Host: "+item.host_username+(item.cohost_username?" · Co-host: "+item.cohost_username:"");
      const status=document.createElement("span");status.className="ranking-status "+item.status;status.textContent=item.status.toUpperCase();
      details.append(title,when,status);
      if(item.started_at){const started=document.createElement("small");started.textContent="Started: "+new Date(item.started_at).toLocaleString();details.append(started)}
      if(item.ended_at){const ended=document.createElement("small");ended.textContent="Ended: "+new Date(item.ended_at).toLocaleString();details.append(ended)}
      if(item.notes){const notes=document.createElement("small");notes.textContent=item.notes;details.append(notes)}
      row.append(details);
      if(canManage&&["scheduled","active"].includes(item.status)){
        const actions=document.createElement("div");actions.className="ranking-actions";
        const options=item.status==="scheduled"?[["active","Start shift"]]:[["completed","End shift"],["cancelled","Cancel shift"]];
        options.forEach(([value,label])=>{const button=document.createElement("button");button.type="button";button.className="ranking-decision";button.textContent=label;button.addEventListener("click",async()=>{button.disabled=true;try{await postJSON("/api/shifts/"+encodeURIComponent(item.id)+"/status",{status:value});await loadShifts()}catch(error){document.getElementById("shift-message").textContent=error.message;button.disabled=false}});actions.append(button)});
        row.append(actions);
      }
      if(canManage){
        const actions=document.createElement("div");actions.className="ranking-actions";
        const deleteBtn=document.createElement("button");deleteBtn.type="button";deleteBtn.className="ranking-decision";deleteBtn.textContent="Delete shift";
        deleteBtn.addEventListener("click",async()=>{
          if(!window.confirm("Permanently delete this shift and all its attendance and activity records?"))return;
          deleteBtn.disabled=true;
          try{
            const response=await fetch("/api/shifts/"+encodeURIComponent(item.id),{method:"DELETE",credentials:"same-origin",headers:{Accept:"application/json"}});
            const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not delete shift.");
            document.getElementById("shift-message").textContent="Shift deleted.";
            await loadShifts();
          }catch(error){document.getElementById("shift-message").textContent=error.message;deleteBtn.disabled=false}
        });
        actions.append(deleteBtn);row.append(actions);
      }
      const attendancePanel=document.createElement("div");attendancePanel.className="attendance-panel";
      const attendanceTitle=document.createElement("b");attendanceTitle.textContent="Shift attendance";
      const records=document.createElement("div");records.className="attendance-records";
      attendancePanel.append(attendanceTitle);
      if(canManage){
        const attendanceForm=document.createElement("form");attendanceForm.className="attendance-form";
        const username=document.createElement("input");username.placeholder="Staff Roblox username";username.minLength=3;username.maxLength=20;username.required=true;username.setAttribute("aria-label","Staff Roblox username");
        const choice=document.createElement("select");choice.innerHTML='<option value="present">Present</option><option value="absent">Absent</option>';
        const save=document.createElement("button");save.type="submit";save.className="ranking-decision";save.textContent="Save attendance";
        attendanceForm.append(username,choice,save);
        attendanceForm.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await postJSON("/api/shifts/"+encodeURIComponent(item.id)+"/attendance",{username:username.value.trim(),attendance:choice.value});username.value="";await loadShiftAttendance(item.id,records);await loadShiftActivity(item.id,activityRecords)}catch(error){document.getElementById("shift-message").textContent=error.message}finally{save.disabled=false}});
        attendancePanel.append(attendanceForm);
      }
      attendancePanel.append(records);row.append(attendancePanel);
      const activityPanel=document.createElement("div");activityPanel.className="attendance-panel";const activityTitle=document.createElement("b");activityTitle.textContent="Shift activity log";const activityRecords=document.createElement("div");activityRecords.className="attendance-records";activityPanel.append(activityTitle,activityRecords);row.append(activityPanel);
      box.append(row);loadShiftAttendance(item.id,records);loadShiftActivity(item.id,activityRecords);
    });
  }catch(error){box.textContent=error.message}
}

async function loadQuotas(){
  const box=document.getElementById("quota-records"),summary=document.getElementById("quota-summary");
  document.getElementById("quotas-access").hidden=!!currentUser;
  box.textContent="Loading weekly in-game activity…";summary.textContent="";
  try{
    const response=await fetch("/api/quotas",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load weekly quotas.");
    const query=document.getElementById("quota-search").value.trim().toLowerCase(),filter=document.getElementById("quota-filter").value;
    const target=20,records=(data.members||[]).map(member=>({...member,minutes:Number(member.seconds||0)/60,met:Number(member.seconds||0)>=1200}));
    const met=records.filter(item=>item.met).length;
    summary.textContent=records.length+" Managers and above · "+met+" meeting quota · "+(records.length-met)+" below quota";
    const filtered=records.filter(item=>(!query||(item.username+" "+item.roleName+" "+item.rank).toLowerCase().includes(query))&&(filter==="all"||(filter==="met"?item.met:!item.met)));
    box.replaceChildren();
    if(!filtered.length){box.textContent="No managers match this filter.";return}
    filtered.forEach(item=>{
      const row=document.createElement("div");row.className="ranking-record";
      const details=document.createElement("div");details.className="ranking-record-details";
      const name=document.createElement("b");name.textContent=item.username+" · "+item.roleName;
      const count=document.createElement("small");count.textContent=item.minutes.toFixed(1)+" of "+target+" minutes this week · Rank "+item.rank;
      const status=document.createElement("span");status.className="ranking-status "+(item.met?"completed":"scheduled");status.textContent=item.met?"QUOTA MET":"BELOW QUOTA";
      details.append(name,count,status);row.append(details);
      const profile=document.createElement("a");profile.href="https://www.roblox.com/users/"+encodeURIComponent(item.userId)+"/profile";profile.target="_blank";profile.rel="noopener";profile.className="ranking-decision";profile.textContent="Roblox profile";row.append(profile);box.append(row);
    });
  }catch(error){box.textContent=error.message}
}
document.getElementById("quota-search").addEventListener("input",loadQuotas);
document.getElementById("quota-filter").addEventListener("change",loadQuotas);

async function loadQualifications(){
  const box=document.getElementById("qualification-records"), summary=document.getElementById("qualification-summary");
  box.textContent="Loading trainee records…";summary.textContent="";
  try{
    const response=await fetch("/api/qualifications",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load training qualifications.");
    const records=data.records||[];
    const people=new Set(records.map(r=>r.trainee_user_id));
    summary.textContent=people.size+" trainees · "+records.length+" training records";
    const query=document.getElementById("qualification-search").value.trim().toLowerCase();
    const pathway=document.getElementById("qualification-track").value;
    const outcome=document.getElementById("qualification-result").value;
    const filtered=records.filter(r=>(!query||[r.trainee_username,r.title,r.track].join(" ").toLowerCase().includes(query))&&
      (pathway==="all"||r.track===pathway)&&(outcome==="all"||r.result===outcome));
    box.replaceChildren();
    if(!filtered.length){box.textContent=records.length?"No training records match these filters.":"No trainee results have been recorded yet.";return}
    filtered.forEach(r=>{
      const row=document.createElement("div");row.className="ranking-record";
      const details=document.createElement("div");details.className="ranking-record-details";
      const title=document.createElement("b");title.textContent=r.trainee_username+" · "+r.track;
      const session=document.createElement("small");session.textContent=r.title+" · "+new Date(r.start_at).toLocaleString();
      const result=document.createElement("span");result.className="ranking-status "+(r.result==="passed"?"completed":r.result==="failed"?"cancelled":"scheduled");result.textContent=r.result.toUpperCase()+" · "+r.attendance.toUpperCase();
      const meta=document.createElement("small");meta.textContent="Recorded by "+r.recorded_by_username+" · Updated "+new Date(r.updated_at).toLocaleString();
      details.append(title,session,result,meta);row.append(details);
      const profile=document.createElement("a");profile.href="https://www.roblox.com/users/"+encodeURIComponent(r.trainee_user_id)+"/profile";profile.target="_blank";profile.rel="noopener";profile.className="ranking-decision";profile.textContent="Roblox profile";row.append(profile);
      box.append(row);
    });
  }catch(error){box.textContent=error.message}
}

let sessionStatusFilter="all", sessionSearchTerm="";
async function loadSessions(){
  const box=document.getElementById("sessions-list"), form=document.getElementById("session-form"), access=document.getElementById("sessions-access-denied");
  const canHost=!!(currentUser&&currentUser.canHostSessions);
  access.hidden=!!currentUser;
  form.querySelectorAll("input,select,textarea,button").forEach(el=>el.disabled=!canHost);
  box.textContent="Loading sessions…";
  try{
    const response=await fetch("/api/sessions",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load sessions.");
    box.replaceChildren();
    if(!data.sessions.length){box.textContent="No training sessions have been scheduled yet.";return}
    const visibleSessions=data.sessions.filter(item=>{
      const statusMatch=sessionStatusFilter==="all"||item.status===sessionStatusFilter;
      const searchable=[item.title,item.track,item.host_username,item.assistant_username,item.notes].join(" ").toLowerCase();
      return statusMatch&&searchable.includes(sessionSearchTerm);
    });
    if(!visibleSessions.length){box.textContent="No sessions match these filters.";return}
    visibleSessions.forEach(item=>{
      const row=document.createElement("div");row.className="ranking-record";
      const details=document.createElement("div");details.className="ranking-record-details";
      const title=document.createElement("b");title.textContent=item.title+" · "+item.track;
      const sub=document.createElement("small");sub.textContent=new Date(item.start_at).toLocaleString()+" · Host: "+item.host_username+(item.assistant_username?" · Assistant: "+item.assistant_username:"");
      const status=document.createElement("span");status.className="ranking-status "+item.status;status.textContent=item.status.toUpperCase();
      details.append(title,sub,status);
      if(item.notes){const note=document.createElement("small");note.textContent=item.notes;details.append(note)}
      row.append(details);
      const serverState=document.createElement("small");
      const serverLabels={opened:"SERVER OPENED",locked:"SERVER LOCKED",delayed:"DELAYED"};
      serverState.className="server-status-label";
      serverState.textContent="Server: "+(serverLabels[item.server_status]||"NOT UPDATED");
      details.append(serverState);
      if(canHost){
        const serverActions=document.createElement("div");serverActions.className="ranking-actions";
        [["opened","Server Opened"],["locked","Server Locked"],["delayed","Delayed"]].forEach(([value,label])=>{
          const button=document.createElement("button");button.type="button";button.className="ranking-decision";button.textContent=label;
          button.addEventListener("click",async()=>{button.disabled=true;try{await postJSON("/api/sessions/"+encodeURIComponent(item.id)+"/server-status",{serverStatus:value});await loadSessions()}catch(error){document.getElementById("session-message").textContent=error.message;button.disabled=false}});
          serverActions.append(button);
        });
        row.append(serverActions);
      }
      if((canHost&&["scheduled","active"].includes(item.status))||(currentUser&&currentUser.canDeleteSessions)){
        const actions=document.createElement("div");actions.className="ranking-actions";
        if(canHost&&["scheduled","active"].includes(item.status)){
          const choices=item.status==="scheduled"?[["active","Start"]]:[["completed","Complete"],["cancelled","Cancel"]];
          choices.forEach(([statusValue,label])=>{const btn=document.createElement("button");btn.type="button";btn.className="ranking-decision";btn.textContent=label;btn.addEventListener("click",async()=>{btn.disabled=true;try{await postJSON("/api/sessions/"+encodeURIComponent(item.id)+"/status",{status:statusValue});await loadSessions()}catch(e){document.getElementById("session-message").textContent=e.message;btn.disabled=false}});actions.append(btn)});
        }
        if(currentUser&&currentUser.canDeleteSessions){
          const deleteBtn=document.createElement("button");deleteBtn.type="button";deleteBtn.className="ranking-decision";deleteBtn.textContent="Delete session";
          deleteBtn.addEventListener("click",async()=>{
            if(!window.confirm("Permanently delete this training session and its attendance records?"))return;
            deleteBtn.disabled=true;
            try{const response=await fetch("/api/sessions/"+encodeURIComponent(item.id),{method:"DELETE",credentials:"same-origin",headers:{Accept:"application/json"}});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not delete session.");await loadSessions()}
            catch(error){document.getElementById("session-message").textContent=error.message;deleteBtn.disabled=false}
          });
          actions.append(deleteBtn);
        }
        row.append(actions);
      }
      const activityPanel=document.createElement("div");activityPanel.className="attendance-panel";
      const activityTitle=document.createElement("b");activityTitle.textContent="Session activity log";
      const activityRecords=document.createElement("div");activityRecords.className="attendance-records";
      activityPanel.append(activityTitle,activityRecords);row.append(activityPanel);loadSessionActivity(item.id,activityRecords);
      const attendancePanel=document.createElement("div");attendancePanel.className="attendance-panel";
      const attendanceTitle=document.createElement("b");attendanceTitle.textContent="Trainee attendance & results";
      const attendanceForm=document.createElement("form");attendanceForm.className="attendance-form";
      const username=document.createElement("input");username.placeholder="Trainee Roblox username";username.minLength=3;username.maxLength=20;username.required=true;username.setAttribute("aria-label","Trainee Roblox username");
      const attendanceSelect=document.createElement("select");attendanceSelect.innerHTML='<option value="present">Present</option><option value="absent">Absent</option>';
      const resultSelect=document.createElement("select");resultSelect.innerHTML='<option value="pending">Result pending</option><option value="passed">Passed</option><option value="failed">Failed</option>';
      const save=document.createElement("button");save.type="submit";save.className="ranking-decision";save.textContent="Save record";save.disabled=!canHost;
      if(canHost){attendanceForm.append(username,attendanceSelect,resultSelect,save);attendanceForm.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await postJSON("/api/sessions/"+encodeURIComponent(item.id)+"/attendance",{username:username.value.trim(),attendance:attendanceSelect.value,result:resultSelect.value});username.value="";await loadAttendance(item.id,records)}catch(error){document.getElementById("session-message").textContent=error.message}finally{save.disabled=false}})}
      const records=document.createElement("div");records.className="attendance-records";
      attendancePanel.append(attendanceTitle);if(canHost)attendancePanel.append(attendanceForm);attendancePanel.append(records);row.append(attendancePanel);box.append(row);
      loadAttendance(item.id,records);
    });
  }catch(error){box.textContent=error.message}
}
document.getElementById("shift-form").addEventListener("submit",async event=>{
  event.preventDefault();
  const message=document.getElementById("shift-message"),button=document.getElementById("shift-submit");
  const startValue=document.getElementById("shift-start").value;
  if(!startValue){message.textContent="Choose a date and time.";return}
  const scheduledAt=new Date(startValue).toISOString();
  if(Date.parse(scheduledAt)<Date.now()-60000){message.textContent="Choose a future date and time.";return}
  button.disabled=true;message.textContent="Scheduling shift…";
  try{
    await postJSON("/api/shifts",{title:document.getElementById("shift-title").value.trim(),scheduledAt,hostUsername:document.getElementById("shift-host").value.trim(),cohostUsername:document.getElementById("shift-cohost").value.trim(),notes:document.getElementById("shift-notes").value.trim()});
    event.target.reset();if(currentUser)document.getElementById("shift-host").value=currentUser.username||"";message.textContent="Staff shift scheduled.";await loadShifts();
  }catch(error){message.textContent=error.message}
  finally{button.disabled=false}
});
document.getElementById("refresh-shifts").addEventListener("click",loadShifts);
document.getElementById("shift-status-filter").addEventListener("change",event=>{shiftStatusFilter=event.target.value;loadShifts()});
document.getElementById("shift-search").addEventListener("input",event=>{shiftSearchTerm=event.target.value.trim().toLowerCase();loadShifts()});

document.getElementById("session-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const message=document.getElementById("session-message"),button=document.getElementById("session-submit");
  const startValue=document.getElementById("session-start").value;
  if(!startValue){message.textContent="Choose a date and time.";return}
  const startAt=new Date(startValue).toISOString();
  if(Date.parse(startAt)<Date.now()-60000){message.textContent="Choose a future date and time.";return}
  button.disabled=true;message.textContent="Scheduling session…";
  try{
    await postJSON("/api/sessions",{title:document.getElementById("session-title").value.trim(),track:document.getElementById("session-track").value,startAt,assistantUsername:document.getElementById("session-assistant").value.trim(),notes:document.getElementById("session-notes").value.trim()});
    e.target.reset();message.textContent="Training session scheduled.";await loadSessions();
  }catch(error){message.textContent=error.message}
  finally{button.disabled=false}
});
document.getElementById("refresh-sessions").addEventListener("click",loadSessions);
document.getElementById("session-status-filter").addEventListener("change",event=>{sessionStatusFilter=event.target.value;loadSessions()});
document.getElementById("session-search").addEventListener("input",event=>{sessionSearchTerm=event.target.value.trim().toLowerCase();loadSessions()});


let moderationCases=[],moderationCanResolve=false;
async function loadModeration(){
  const box=document.getElementById("moderation-cases"),denied=document.getElementById("moderation-denied"),workspace=document.getElementById("moderation-workspace");
  const permitted=!!(currentUser&&currentUser.canViewModeration);
  denied.hidden=permitted;workspace.hidden=!permitted;
  if(!permitted){box.textContent="Your current Silvermart rank does not have permission to access moderation.";return}
  box.textContent="Loading moderation cases…";
  try{
    const response=await fetch("/api/moderation",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load moderation cases.");
    moderationCases=data.cases||[];moderationCanResolve=!!data.canResolve;renderModeration();
  }catch(error){box.textContent=error.message}
}
function renderModeration(){
  const box=document.getElementById("moderation-cases"),summary=document.getElementById("moderation-summary");
  const query=document.getElementById("moderation-search").value.trim().toLowerCase(),filter=document.getElementById("moderation-filter").value;
  const rows=moderationCases.filter(item=>(filter==="all"||item.status===filter)&&[item.target_username,item.action,item.reason,item.created_by_username].join(" ").toLowerCase().includes(query));
  summary.textContent=rows.length+" cases shown · "+moderationCases.length+" total";
  box.replaceChildren();
  if(!rows.length){box.textContent="No moderation cases match this search.";return}
  rows.forEach(item=>{
    const row=document.createElement("div");row.className="ranking-record";
    const details=document.createElement("div");details.className="ranking-record-details";
    const title=document.createElement("b");title.textContent=item.target_username+" · "+item.action.replaceAll("_"," ").toUpperCase();
    const meta=document.createElement("small");meta.textContent=item.reason+" · Recorded by "+item.created_by_username+" ("+item.created_by_role+") · "+new Date(item.created_at).toLocaleString();
    const status=document.createElement("span");status.className="ranking-status "+(item.status==="resolved"?"completed":"scheduled");status.textContent=item.status.toUpperCase();
    details.append(title,meta,status);
    if(item.evidence_url){const evidence=document.createElement("a");evidence.href=item.evidence_url;evidence.target="_blank";evidence.rel="noopener noreferrer";evidence.className="profile-link";evidence.textContent="Open evidence link";details.append(evidence)}
    if(item.resolution_note){const resolution=document.createElement("small");resolution.textContent="Resolution: "+item.resolution_note+" · "+item.resolved_by_username+" · "+new Date(item.resolved_at).toLocaleString();details.append(resolution)}
    row.append(details);
    if(item.status==="open"&&moderationCanResolve){
      const actions=document.createElement("div");actions.className="ranking-actions";
      const resolve=document.createElement("button");resolve.type="button";resolve.className="ranking-decision";resolve.textContent="Resolve case";
      resolve.addEventListener("click",async()=>{const note=window.prompt("Optional resolution note:","");if(note===null)return;resolve.disabled=true;try{await postJSON("/api/moderation/"+encodeURIComponent(item.id)+"/resolve",{note});document.getElementById("moderation-message").textContent="Case resolved.";await loadModeration()}catch(error){document.getElementById("moderation-message").textContent=error.message;resolve.disabled=false}});
      actions.append(resolve);row.append(actions);
    }
    box.append(row);
  });
}
document.getElementById("moderation-form").addEventListener("submit",async event=>{
  event.preventDefault();const button=document.getElementById("moderation-submit"),message=document.getElementById("moderation-message");
  button.disabled=true;message.textContent="Saving moderation record…";
  try{
    await postJSON("/api/moderation",{username:document.getElementById("moderation-user").value.trim(),action:document.getElementById("moderation-action").value,reason:document.getElementById("moderation-reason").value.trim(),evidenceUrl:document.getElementById("moderation-evidence").value.trim()});
    event.target.reset();message.textContent="Moderation record saved.";await loadModeration();
  }catch(error){message.textContent=error.message}
  finally{button.disabled=false}
});
document.getElementById("refresh-moderation").addEventListener("click",loadModeration);
document.getElementById("moderation-search").addEventListener("input",renderModeration);
document.getElementById("moderation-filter").addEventListener("change",renderModeration);

let logbookEntries=[];
async function loadLogbook(){
  const box=document.getElementById("logbook-records"),summary=document.getElementById("logbook-summary");
  box.textContent="Loading management records…";summary.textContent="";
  try{
    const response=await fetch("/api/logbook",{credentials:"same-origin",headers:{Accept:"application/json"}});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load the logbook.");
    logbookEntries=data.entries||[];renderLogbook();
  }catch(error){box.textContent=error.message}
}
function renderLogbook(){
  const box=document.getElementById("logbook-records"),summary=document.getElementById("logbook-summary");
  const query=document.getElementById("logbook-search").value.trim().toLowerCase(),category=document.getElementById("logbook-category").value;
  const rows=logbookEntries.filter(x=>(category==="all"||x.category===category)&&[x.category,x.event,x.details,x.actor_username,x.actor_role].join(" ").toLowerCase().includes(query));
  summary.textContent=rows.length+" records shown · "+logbookEntries.length+" total loaded";
  box.replaceChildren();
  if(!rows.length){box.textContent="No management records match this search.";return}
  rows.forEach(item=>{
    const row=document.createElement("div");row.className="ranking-audit-row";
    const title=document.createElement("b");title.textContent=item.category+" · "+String(item.event||"Activity").replaceAll("_"," ").toUpperCase();
    const detail=document.createElement("small");detail.textContent=(item.details||"No additional details")+(item.actor_username?" · By "+item.actor_username:"")+(item.actor_role?" ("+item.actor_role+")":"")+" · "+new Date(item.created_at).toLocaleString();
    row.append(title,detail);box.append(row);
  });
}
document.getElementById("logbook-search").addEventListener("input",renderLogbook);
document.getElementById("logbook-category").addEventListener("change",renderLogbook);
document.getElementById("refresh-logbook").addEventListener("click",loadLogbook);

function loadRankingWorkspace(){
  const denied=document.getElementById("ranking-denied"),workspace=document.getElementById("ranking-workspace");
  const allowed=!!(currentUser&&currentUser.canRank);
  denied.hidden=allowed;workspace.hidden=!allowed;
  if(!allowed)return;
  if(!membersLoaded)loadMembers(true);
  const roleSelect=document.getElementById("ranking-role");
  if(roleSelect.options.length===1)plannedRanks.forEach(([rank,name])=>{const option=document.createElement("option");option.value=String(rank);option.textContent=name+" · "+rank;roleSelect.append(option)});
  renderRankingMembers();
  loadRankingData();
}
function renderRankingMembers(){
  const search=document.getElementById("ranking-member").value.trim().toLowerCase();
  const select=document.getElementById("ranking-target"),previous=select.value;
  select.replaceChildren(new Option("Select a member",""));
  members.filter(m=>[m.username,m.displayName,m.roleName].some(v=>String(v||"").toLowerCase().includes(search)))
    .forEach(m=>{const option=new Option(m.displayName+" (@"+m.username+") — "+m.roleName+" · "+m.rank,String(m.userId));option.dataset.rank=String(m.rank);option.dataset.username=m.username;select.append(option)});
  if([...select.options].some(o=>o.value===previous))select.value=previous;
}
document.getElementById("ranking-member").addEventListener("input",renderRankingMembers);
document.getElementById("review-ranking").addEventListener("click",async()=>{
  const member=document.getElementById("ranking-target"),role=document.getElementById("ranking-role"),preview=document.getElementById("ranking-preview"),message=document.getElementById("ranking-message");
  const selected=member.options[member.selectedIndex],target=plannedRanks.find(([rank])=>String(rank)===role.value);
  if(!member.value||!target){preview.hidden=false;preview.textContent="Choose a member and a planned rank first.";return}
  const button=document.getElementById("review-ranking");button.disabled=true;message.textContent="Submitting request…";
  try{await postJSON("/api/ranking/requests",{targetUserId:member.value,targetUsername:selected.dataset.username,targetRank:target[0]});preview.hidden=false;preview.textContent="Request submitted for "+selected.dataset.username+" → "+target[1]+". Another HR member must approve it.";message.textContent="Ranking request submitted.";await loadRankingData()}
  catch(error){message.textContent=error.message}
  finally{button.disabled=false}
});
async function loadRankingData(){
  const requestsBox=document.getElementById("ranking-requests"),auditBox=document.getElementById("ranking-audit"),message=document.getElementById("ranking-message");
  if(!requestsBox)return;
  requestsBox.textContent="Loading ranking requests…";auditBox.textContent="Loading audit log…";
  try{
    const response=await fetch("/api/ranking/requests",{credentials:"same-origin",headers:{Accept:"application/json"}}),data=await response.json();
    if(!response.ok)throw new Error(data.error||"Could not load ranking requests.");
    requestsBox.replaceChildren();
    if(!data.requests.length)requestsBox.textContent="No ranking requests yet.";
    data.requests.forEach(item=>{
      const row=document.createElement("div");row.className="ranking-record";
      const details=document.createElement("div");details.className="ranking-record-details";
      const title=document.createElement("b");title.textContent=item.target_username+" → "+item.target_role;
      const sub=document.createElement("small");sub.textContent="Current: "+item.current_role+" ("+item.current_rank+") · Requested by "+item.requester_username+" · "+new Date(item.created_at).toLocaleString();
      const status=document.createElement("span");status.className="ranking-status "+item.status;status.textContent=item.status.toUpperCase();
      details.append(title,sub,status);row.append(details);
      if(item.status==="pending"&&currentUser&&currentUser.canApproveRank&&item.requester_user_id!==String(currentUser.userId)){
        const actions=document.createElement("div");actions.className="ranking-actions";
        ["approved","rejected"].forEach(decision=>{const button=document.createElement("button");button.type="button";button.className="ranking-decision";button.textContent=decision==="approved"?"Approve":"Reject";button.addEventListener("click",async()=>{button.disabled=true;try{await postJSON("/api/ranking/requests/"+encodeURIComponent(item.id)+"/decision",{decision});await loadRankingData()}catch(error){message.textContent=error.message;button.disabled=false}});actions.append(button)});
        row.append(actions);
      }else if(item.status==="pending"){const note=document.createElement("small");note.textContent=(item.requester_user_id===String(currentUser.userId))?"You cannot decide your own request.":(currentUser&&currentUser.canApproveRank?"":"Only staff above rank 150 can approve or reject requests.");row.append(note)}
      requestsBox.append(row);
    });
    auditBox.replaceChildren();
    if(!data.audit.length)auditBox.textContent="No ranking audit events yet.";
    data.audit.forEach(item=>{const row=document.createElement("div");row.className="ranking-audit-row";const main=document.createElement("b");main.textContent=item.event.toUpperCase()+" · "+item.actor_username;const detail=document.createElement("small");detail.textContent=item.details+" · "+new Date(item.created_at).toLocaleString();row.append(main,detail);auditBox.append(row)});
    message.textContent="";
  }catch(error){requestsBox.textContent=error.message;auditBox.textContent="Audit log unavailable.";message.textContent=error.message}
}

document.getElementById("member-search").addEventListener("input",renderMembers);
document.getElementById("qualification-search").addEventListener("input",loadQualifications);
document.getElementById("qualification-track").addEventListener("change",loadQualifications);
document.getElementById("qualification-result").addEventListener("change",loadQualifications);
document.getElementById("load-more-members").addEventListener("click",()=>loadMembers(false));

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
  try{const data=await postJSON("/api/verification/start",{username});document.getElementById("verification-code").textContent=data.code;document.getElementById("profile-link").href="https://www.roblox.com/users/"+encodeURIComponent(data.userId)+"/profile";step.hidden=false;message.textContent="Code created. It expires in 10 minutes."}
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
    if(data.authenticated&&data.user){currentUser=data.user;renderSettings();if(location.hash==="#ranking")loadRankingWorkspace();if(location.hash==="#sessions")loadSessions();if(location.hash==="#shifts")loadShifts();if(location.hash==="#quotas")loadQuotas();if(location.hash==="#moderation")loadModeration();login.hidden=true;signed.hidden=false;logout.hidden=false;signed.textContent=data.user.displayName+" · "+data.user.roleName;avatar.textContent=(data.user.displayName||"SM").slice(0,2).toUpperCase();if(notice){notice.querySelector("b").textContent="Signed in successfully";notice.querySelector("p").textContent="Welcome, "+data.user.displayName+". Your Silvermart role is "+data.user.roleName+" (rank "+data.user.rank+")."}}
  }catch(error){console.warn("Account status unavailable",error)}
  if(!currentUser)renderSettings();
}

async function loadPermissions(){const message=document.getElementById("permissions-message"),button=document.getElementById("save-permissions");try{const response=await fetch("/api/permissions",{credentials:"same-origin",headers:{Accept:"application/json"}}),data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load permissions.");document.querySelectorAll("[data-permission]").forEach(input=>{input.value=String(data.permissions[input.dataset.permission]??input.value);input.disabled=!data.canManage;});button.hidden=!data.canManage;document.getElementById("permissions-access-note").textContent=data.canManage?"You can edit these thresholds. The server enforces every saved permission.":"Read-only: ranks 254 and above can change permissions.";}catch(error){message.textContent=error.message;button.disabled=true;}}
document.getElementById("save-permissions").addEventListener("click",async()=>{const button=document.getElementById("save-permissions"),message=document.getElementById("permissions-message"),permissions={};document.querySelectorAll("[data-permission]").forEach(input=>permissions[input.dataset.permission]=Number(input.value));if(Object.values(permissions).some(v=>!Number.isInteger(v)||v<1||v>255)){message.textContent="Enter a whole-number rank from 1 to 255 for every action.";return;}button.disabled=true;message.textContent="Saving permissions…";try{const response=await fetch("/api/permissions",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({permissions})}),data=await response.json();if(!response.ok)throw new Error(data.error||"Could not save permissions.");message.textContent="Permissions saved successfully.";}catch(error){message.textContent=error.message;}finally{button.disabled=false;}});

function renderSettings(){
  const signed=!!currentUser;
  if(signed&&Number(currentUser.rank)>=250&&location.hash==="#settings")loadPermissions();
  const allowed=!!(currentUser&&Number(currentUser.rank)>=250);
  const settingsLink=document.querySelector('[data-page="settings"]');
  if(settingsLink)settingsLink.hidden=!allowed;
  const settingsView=document.getElementById("settings-view");
  if(settingsView&&!allowed)settingsView.hidden=true;
  document.getElementById("settings-display-name").textContent=signed?(currentUser.displayName||currentUser.username):"Not signed in";
  document.getElementById("settings-username").textContent=signed?"@"+currentUser.username+" · Roblox user ID "+currentUser.userId:"Sign in with Roblox to view account details.";
  document.getElementById("settings-role").textContent=signed?currentUser.roleName+" · Rank "+currentUser.rank:"No active session";
  document.getElementById("settings-avatar").textContent=signed?(currentUser.displayName||currentUser.username).slice(0,2).toUpperCase():"SM";
  document.getElementById("settings-signout").hidden=!signed;
}
document.getElementById("settings-refresh").addEventListener("click",async()=>{
  const message=document.getElementById("settings-message"),button=document.getElementById("settings-refresh");
  button.disabled=true;message.textContent="Refreshing account details…";
  await loadAccount();
  message.textContent=currentUser?"Account details refreshed.":"No active sign-in was found.";
  button.disabled=false;
});
document.getElementById("settings-signout").addEventListener("click",()=>document.getElementById("logout").click());
document.getElementById("logout").addEventListener("click",async()=>{await fetch("/auth/logout",{method:"POST",credentials:"same-origin"});location.reload()});
loadAccount();
