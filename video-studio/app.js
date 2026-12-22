import {authReady,auth,getAccountProfile} from "../auth/auth-client.js";
const $=id=>document.getElementById(id);
const storageKey="trivexaai_video_studio_projects_v1";
let selectedRatio="16:9",projects=[];
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(window.__studioToast);window.__studioToast=setTimeout(()=>el.classList.remove("show"),3800);}
function readProjects(){try{const data=JSON.parse(localStorage.getItem(storageKey)||"[]");return Array.isArray(data)?data:[]}catch{return[]}}
let pendingDeleteProjectId=null,deleteReturnFocus=null,deletePreviousOverflow="";
function openStudioDatabase(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open("trivexaai-video-studio",2);
  request.onupgradeneeded=()=>{
   const database=request.result;
   if(!database.objectStoreNames.contains("projects"))database.createObjectStore("projects",{keyPath:"id"});
   if(!database.objectStoreNames.contains("assets"))database.createObjectStore("assets",{keyPath:"id"});
   if(!database.objectStoreNames.contains("recovery"))database.createObjectStore("recovery",{keyPath:"id"});
  };
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||new Error("Could not open project storage."));
  request.onblocked=()=>reject(new Error("Project storage is busy. Please close other Video Studio tabs and try again."));
 });
}
async function deleteProjectData(projectId){
 const database=await openStudioDatabase();
 try{
  await new Promise((resolve,reject)=>{
   let transaction;
   try{
    transaction=database.transaction(["projects","assets","recovery"],"readwrite");
    const projectStore=transaction.objectStore("projects");
    const assetStore=transaction.objectStore("assets");
    projectStore.delete(projectId);
    transaction.objectStore("recovery").delete(projectId);
    const request=assetStore.getAll();
    request.onsuccess=()=>{
     for(const asset of request.result||[]){
      if(asset.projectId===projectId)assetStore.delete(asset.id);
     }
    };
    request.onerror=()=>reject(request.error||new Error("Could not read project media."));
    transaction.oncomplete=()=>resolve();
    transaction.onerror=()=>reject(transaction.error||new Error("Project deletion failed."));
    transaction.onabort=()=>reject(transaction.error||new Error("Project deletion was cancelled."));
   }catch(error){reject(error);}
  });
 }finally{database.close();}
}
async function repairProjectIndex(){
 const database=await openStudioDatabase();
 let records=[];
 try{
  records=await new Promise((resolve,reject)=>{
   const request=database.transaction("projects","readonly").objectStore("projects").getAll();
   request.onsuccess=()=>resolve(request.result||[]);
   request.onerror=()=>reject(request.error||new Error("Could not rebuild the Video Studio project list."));
  });
 }finally{database.close();}
 const byId=new Map(readProjects().filter(item=>item&&item.id).map(item=>[item.id,item]));
 for(const record of records){
  if(!record||!record.id)continue;
  const previous=byId.get(record.id)||{};
  byId.set(record.id,{...previous,id:record.id,...(record.ownerUid?{ownerUid:record.ownerUid}:{}),name:record.name||previous.name||"Untitled project",ratio:record.ratio||previous.ratio||"16:9",ratioLabel:record.ratioLabel||previous.ratioLabel||record.ratio||"16:9",resolution:record.resolution||previous.resolution||"1920x1080",resolutionLabel:record.resolutionLabel||previous.resolutionLabel||String(record.resolution||"1920x1080").replace("x"," × "),fps:Number(record.fps||previous.fps)||30,createdAt:record.createdAt||previous.createdAt||new Date().toISOString(),updatedAt:record.updatedAt||previous.updatedAt||new Date().toISOString()});
 }
 const rebuilt=[...byId.values()].sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0));
 try{localStorage.setItem(storageKey,JSON.stringify(rebuilt));}catch(error){}
 return rebuilt;
}
function closeProjectDeleteModal(){
 const modal=$("projectDeleteModal");
 if(modal)modal.hidden=true;
 document.body.style.overflow=deletePreviousOverflow;
 pendingDeleteProjectId=null;
 const target=deleteReturnFocus;
 deleteReturnFocus=null;
 if(target&&target.isConnected)target.focus();
}
function askDeleteProject(projectId,sourceButton){
 const item=projects.find(p=>p.id===projectId&&p.ownerUid===auth?.currentUser?.uid);
 if(!item)return;
 pendingDeleteProjectId=projectId;
 deleteReturnFocus=sourceButton||null;
 deletePreviousOverflow=document.body.style.overflow;
 $("projectDeleteName").textContent=item.name||"Untitled project";
 $("projectDeleteModal").hidden=false;
 document.body.style.overflow="hidden";
 $("cancelDeleteProject").focus();
}
async function confirmProjectDeletion(){
 const projectId=pendingDeleteProjectId;
 if(!projectId)return;
 const button=$("confirmDeleteProject");
 const originalLabel=button.textContent;
 const storedProjects=readProjects();
 const previousProjects=storedProjects.length?storedProjects:projects.slice();
 const remaining=previousProjects.filter(p=>p.id!==projectId);
 button.disabled=true;button.textContent="Deleting…";
 try{
  await deleteProjectData(projectId);
  try{localStorage.setItem(storageKey,JSON.stringify(remaining));}catch(error){}
  pendingDeleteProjectId=null;
  const target=deleteReturnFocus;deleteReturnFocus=null;
  $("projectDeleteModal").hidden=true;
  document.body.style.overflow=deletePreviousOverflow;
  projects=remaining;renderProjects();
  toast("Project and its saved media were deleted from this device.");
  const focusTarget=$("projectList").querySelector("[data-open]")||$("createProject");
  if(target&&target.isConnected)target.focus();else focusTarget?.focus();
 }catch(error){
  toast("Could not delete this project. Your saved project has been kept. "+(error?.message||"Please try again."));
 }finally{
  button.disabled=false;button.textContent=originalLabel;
 }
}
function openProjectEditor(projectId){
 const screen=$("editorLaunchLoading");
 const message=$("editorLaunchMessage");
 if(screen){
  if(message)message.textContent="Opening your project and preparing the editor…";
  screen.hidden=false;
  screen.style.display="grid";
  document.body.style.overflow="hidden";
 }
 const destination="editor.html?id="+encodeURIComponent(projectId)+"&v=20261120-loader4";
 requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{location.assign(destination);},650)));
}
function renderProjects(rebuiltIndex){
 const uid=auth?.currentUser?.uid;projects=(Array.isArray(rebuiltIndex)?rebuiltIndex:readProjects()).filter(p=>uid&&p&&p.ownerUid===uid);const list=$("projectList");
 if(!projects.length){list.innerHTML='<div class="empty">No projects yet. Create your first video project above.</div>';return;}
 list.innerHTML=projects.slice().reverse().map(p=>{
  const id=escapeHtml(p.id),name=escapeHtml(p.name||"Untitled project");
  const details=escapeHtml(p.ratioLabel||"")+' · '+escapeHtml(p.resolutionLabel||"")+' · '+escapeHtml(String(p.fps||30))+' FPS';
  return '<div class="project-item" role="listitem"><div><strong>'+name+'</strong><small>'+details+'</small></div><div class="project-item-actions"><button type="button" data-open="'+id+'">Open Editor</button><button type="button" class="project-delete-button" data-delete="'+id+'" aria-label="Delete project '+name+'">Delete</button></div></div>';
 }).join("");
 list.querySelectorAll("[data-open]").forEach(button=>button.addEventListener("click",()=>{
  const item=projects.find(p=>p.id===button.dataset.open);if(item)openProjectEditor(item.id);
 }));
 list.querySelectorAll("[data-delete]").forEach(button=>button.addEventListener("click",()=>askDeleteProject(button.dataset.delete,button)));
}
async function recoverLegacyVideoProjects(){
 const uid=auth?.currentUser?.uid;if(!uid){toast("Please sign in before recovering older projects.");return;}
 const button=$("recoverLegacyVideoProjects");button.disabled=true;
 try{
  const all=readProjects(),legacy=all.filter(p=>p&&!p.ownerUid);
  if(!legacy.length){toast("No unlinked older projects were found.");return;}
  if(!confirm("Found "+legacy.length+" older project(s) without saved account ownership. Recover them into the currently signed-in account? Only continue if these projects are yours. Projects linked to another account will not be changed."))return;
  const database=await openStudioDatabase(),claimed=new Set();
  try{
   await new Promise((resolve,reject)=>{
    const tx=database.transaction("projects","readwrite"),store=tx.objectStore("projects");
    const request=store.getAll();
    request.onsuccess=()=>{
     const records=request.result||[];
     for(const meta of legacy){
      const record=records.find(item=>item&&item.id===meta.id);
      if(record?.ownerUid&&record.ownerUid!==uid)continue;
      if(record)store.put({...record,ownerUid:uid});
      claimed.add(meta.id);
     }
    };
    request.onerror=()=>reject(request.error||new Error("Could not inspect stored project records."));
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error("Could not recover older projects."));tx.onabort=()=>reject(tx.error||new Error("Project recovery was cancelled."));
   });
  }finally{database.close();}
  const updated=all.map(item=>claimed.has(item.id)?{...item,ownerUid:uid}:item);
  localStorage.setItem(storageKey,JSON.stringify(updated));
  renderProjects();toast(claimed.size+" older project(s) linked to this account. Other accounts' projects were left untouched.");
 }catch(error){toast(error?.message||"Older projects could not be recovered.");}
 finally{button.disabled=false;}
}
$("recoverLegacyVideoProjects").addEventListener("click",recoverLegacyVideoProjects);
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function setRatio(r){selectedRatio=r;document.querySelectorAll(".ratio").forEach(b=>{const on=b.dataset.ratio===r;b.classList.toggle("selected",on);b.setAttribute("aria-pressed",String(on));});$("customFields").classList.toggle("show",r==="custom");const size={"9:16":"1080x1920","4:5":"1080x1350","1:1":"1080x1080","16:9":"1920x1080"}[r];if(size){let option=[...$("resolution").options].find(o=>o.value===size);if(!option){option=document.createElement("option");option.value=size;option.textContent=size.replace("x"," × ")+" (Aspect preset)";$("resolution").append(option);}$("resolution").value=size;}}
document.querySelectorAll(".ratio").forEach(b=>b.addEventListener("click",()=>setRatio(b.dataset.ratio)));
const presets={youtube:{ratio:"16:9",resolution:"1920x1080",fps:"30"},shorts:{ratio:"9:16",resolution:"1080x1920",fps:"30"},square:{ratio:"1:1",resolution:"1080x1080",fps:"30"},portrait:{ratio:"4:5",resolution:"1080x1350",fps:"30"}};
function applyPreset(key){const p=presets[key];setRatio(p.ratio);const option=[...$("resolution").options].find(o=>o.value===p.resolution);if(option)$("resolution").value=p.resolution;else{const o=document.createElement("option");o.value=p.resolution;o.textContent=p.resolution.replace("x"," × ")+" (Preset)";$("resolution").append(o);$("resolution").value=p.resolution;}$("fps").value=p.fps;toast("Preset applied. You can adjust any setting.");}
document.querySelectorAll("[data-preset]").forEach(b=>b.addEventListener("click",()=>applyPreset(b.dataset.preset)));
$("quickPreset").addEventListener("click",()=>applyPreset("youtube"));
$("createProject").addEventListener("click",()=>{const name=$("projectName").value.trim();if(!name){toast("Please enter a project name.");$("projectName").focus();return;}let resolution=$("resolution").value;if(selectedRatio==="custom"){const w=Number($("customWidth").value),h=Number($("customHeight").value);if(!Number.isInteger(w)||!Number.isInteger(h)||w<240||h<240||w>3840||h>3840){toast("Custom width and height must be between 240 and 3840 pixels.");return;}resolution=w+"x"+h;}const [w,h]=resolution.split("x").map(Number);const ratioLabel=selectedRatio==="custom"?"Custom ("+w+":"+h+")":selectedRatio;const project={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),ownerUid:auth.currentUser.uid,name,ratio:selectedRatio,ratioLabel,resolution,resolutionLabel:w+" × "+h,fps:Number($("fps").value),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};projects=readProjects();projects.push(project);try{localStorage.setItem(storageKey,JSON.stringify(projects));renderProjects();openProjectEditor(project.id);}catch(e){toast("Could not save this project in your browser. Check available storage.");}});
$("cancelDeleteProject").addEventListener("click",closeProjectDeleteModal);
$("confirmDeleteProject").addEventListener("click",confirmProjectDeletion);
$("projectDeleteModal").addEventListener("click",event=>{if(event.target===$("projectDeleteModal"))closeProjectDeleteModal();});
window.addEventListener("keydown",event=>{if(event.key==="Escape"&&!$("projectDeleteModal").hidden&&!$("confirmDeleteProject").disabled){event.preventDefault();closeProjectDeleteModal();}});
function setStudioStartupMessage(message){if(typeof window.__setStudioStartupMessage==="function")window.__setStudioStartupMessage(message);}
function hideStudioStartupLoading(){if(typeof window.__hideStudioStartupLoading==="function")window.__hideStudioStartupLoading();}
async function start(){
 try{
  setStudioStartupMessage("Checking your TrivexaAI account…");
  await authReady;
  if(!auth?.currentUser){const next=location.href;location.replace("../auth/login.html?next="+encodeURIComponent(next));return;}
  setStudioStartupMessage("Verifying Video Studio access…");
  const profile=await getAccountProfile();
  if(!profile?.access?.videoStudio){
   $("locked").hidden=false;
   hideStudioStartupLoading();
   return;
  }
  setStudioStartupMessage("Preparing your projects and creative workspace…");
  let repairedIndex=null;try{repairedIndex=await repairProjectIndex();}catch(error){toast("The project list could not be fully repaired. Saved IndexedDB project data has been kept.");}
  renderProjects(repairedIndex);
  $("app").hidden=false;
  hideStudioStartupLoading();
  const aiDeleteProjectId=new URLSearchParams(location.search).get("aiDeleteProject");
  if(aiDeleteProjectId){
   const target=projects.find(item=>item.id===aiDeleteProjectId);
   try{history.replaceState(null,"",location.pathname+location.hash);}catch(error){}
   if(target)requestAnimationFrame(()=>askDeleteProject(aiDeleteProjectId,null));
   else toast("The project requested by AI is no longer available. Nothing was deleted.");
  }
 }catch(e){
  if(e.status===401){location.replace("../auth/login.html?next="+encodeURIComponent(location.href));return;}
  if(e.status===403||e.code==="ADVANCED_ACCESS_REQUIRED"||e.code==="VIDEO_STUDIO_ACCESS_REQUIRED"){
   $("locked").hidden=false;
   hideStudioStartupLoading();
   return;
  }
  $("locked").hidden=false;
  $("locked").querySelector(".project-access-copy").textContent="We could not verify your Video Studio access. Please refresh the page or contact support. ("+e.message+")";
  hideStudioStartupLoading();
 }
}
start();
