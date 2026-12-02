const TOOL_LABELS={"photo-editor":"Photo Editor","video-studio":"Video Studio","shorts-maker":"AI Shorts Maker"};
const MANIFEST_SCHEMA="trivexaai.cloud-project";
function clean(value,seen=new WeakSet()){
 if(value===null||typeof value==="string"||typeof value==="boolean")return value;
 if(typeof value==="number")return Number.isFinite(value)?value:null;
 if(typeof value==="bigint"||typeof value==="function"||typeof value==="undefined")return undefined;
 if(value instanceof Blob||value instanceof ArrayBuffer||ArrayBuffer.isView(value))return {__localMedia:true,name:value.name||"",type:value.type||value.constructor?.name||"binary-media",size:value.size||0};
 if(typeof value!=="object")return undefined;
 if(seen.has(value))return "[Circular]";
 seen.add(value);
 let out;
 if(Array.isArray(value))out=value.map(v=>clean(v,seen));
 else{
  out={};
  for(const [k,v] of Object.entries(value)){
   if(k==="ownerUid"||k==="blob"||k==="video"||k==="thumbnail"||k==="previewUrl"){
    if((k==="blob"||k==="video")&&v&&(typeof Blob!=="undefined")&&v instanceof Blob){
     out.missingMedia=true;
     out.missingMediaName=String(v.name||value.name||"Original media").slice(0,140);
    }
    continue;
   }
   const c=clean(v,seen);if(c!==undefined)out[k]=c;
  }
 }
 seen.delete(value);return out;
}
function plainObject(value){return !!value&&typeof value==="object"&&!Array.isArray(value);}
function validateTree(value,depth=0,budget={nodes:0}){
 if(depth>40||++budget.nodes>30000)throw new Error("This backup is too complex to restore safely.");
 if(value===null||typeof value==="string"||typeof value==="boolean")return;
 if(typeof value==="number"){if(!Number.isFinite(value))throw new Error("This backup contains an invalid number.");return;}
 if(Array.isArray(value)){if(value.length>12000)throw new Error("This backup contains too many items.");for(const item of value)validateTree(item,depth+1,budget);return;}
 if(!plainObject(value))throw new Error("This backup contains an unsupported data type.");
 for(const [key,item] of Object.entries(value)){
  if(["__proto__","prototype","constructor"].includes(key))throw new Error("This backup contains an unsafe property.");
  if(key.length>160)throw new Error("This backup contains an invalid property name.");
  validateTree(item,depth+1,budget);
 }
}
function validateManifest(manifest,expectedTool){
 if(!plainObject(manifest)||manifest.schema!==MANIFEST_SCHEMA||manifest.version!==1||manifest.tool!==expectedTool)throw new Error("This backup uses an unsupported format or workspace.");
 const data=manifest.projectData;
 if(!plainObject(data))throw new Error("The backup project structure is missing.");
 const serialized=JSON.stringify(manifest);
 if(new TextEncoder().encode(serialized).byteLength>900*1024)throw new Error("This backup is too large to restore safely.");
 validateTree(data);
 if(expectedTool==="photo-editor"){
  if(!Number.isFinite(Number(data.width))||!Number.isFinite(Number(data.height))||Number(data.width)<1||Number(data.height)<1||Number(data.width)>16000||Number(data.height)>16000||!Array.isArray(data.layers)||data.layers.length>3000||!plainObject(data.adjust))throw new Error("The Photo Editor backup structure is invalid.");
 }else if(expectedTool==="video-studio"){
  if(!plainObject(data.project)||typeof data.project.id!=="string"||!Array.isArray(data.clips)||data.clips.length>5000||!Array.isArray(data.assets)||data.assets.length>2000)throw new Error("The Video Studio backup structure is invalid.");
 }else if(expectedTool==="shorts-maker"){
  if(typeof data.id!=="string"||!data.id||typeof data.name!=="string"||!Number.isInteger(Number(data.count))||Number(data.count)<1||Number(data.count)>10||!Array.isArray(data.transcript||[])||!Array.isArray(data.highlights||[])||!Array.isArray(data.captions||[]))throw new Error("The AI Shorts Maker backup structure is invalid.");
 }else throw new Error("This workspace is not supported.");
 return data;
}
export function mountCloudProjectSync({tool,workerRequest,getCurrent,restoreProject}){
 if(!TOOL_LABELS[tool]||typeof workerRequest!=="function"||typeof getCurrent!=="function")return;
 if(document.getElementById("txCloudSync"))return;
 const style=document.createElement("style");style.textContent=`
 #txCloudSync{position:fixed;right:18px;bottom:18px;z-index:99999;font:13px/1.45 Inter,system-ui,sans-serif;color:#f7f2ff}
 #txCloudSync button{font:inherit;cursor:pointer}
 #txCloudToggle{border:1px solid #8064c9;border-radius:12px;padding:11px 15px;background:linear-gradient(110deg,#4932a0,#7b35a9);color:#fff;font-weight:750;box-shadow:0 8px 28px #0008}
 #txCloudPanel{display:none;width:min(390px,calc(100vw - 32px));max-height:70vh;overflow:auto;margin-bottom:9px;padding:15px;border:1px solid #51416e;border-radius:15px;background:#171525;box-shadow:0 15px 50px #000b}
 #txCloudPanel.open{display:block}#txCloudPanel h3{margin:0 0 5px;font-size:16px}#txCloudPanel p{color:#c4bbd8;margin:6px 0 12px;font-size:12px}
 #txCloudActions{display:flex;gap:7px;flex-wrap:wrap}#txCloudActions button,.tx-cloud-item button{border:1px solid #51436e;border-radius:8px;background:#29233d;color:#fff;padding:8px 10px;font-weight:650}
 #txCloudSave{background:#6842c4!important;border-color:#8f6be0!important}#txCloudStatus{min-height:18px;margin-top:10px;color:#b9f4d0;font-size:12px}
 .tx-cloud-item{display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid #393149;padding:9px 0}
 .tx-cloud-item strong{display:block;font-size:12px}.tx-cloud-item small{display:block;color:#aaa0bd;font-size:10px}
 .tx-cloud-item-actions{display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end}.tx-cloud-item-actions button[data-restore]{background:#42316f;border-color:#8b72ce}
 .tx-cloud-item button:disabled{opacity:.55;cursor:wait}
 `;document.head.append(style);
 const root=document.createElement("div");root.id="txCloudSync";root.innerHTML='<div id="txCloudPanel" role="dialog" aria-label="Cloud project backups" aria-modal="false"><h3>Cloud Project Sync</h3><p>Back up project settings and editing structure to your account. Original photos, videos and audio stay on this device. Restored projects need their source media reselected.</p><div id="txCloudActions"><button id="txCloudSave" type="button">↑ Save Current Project</button><button id="txCloudRefresh" type="button">Refresh List</button></div><div id="txCloudStatus" role="status" aria-live="polite"></div><div id="txCloudList"></div></div><button id="txCloudToggle" type="button" aria-expanded="false">☁ Cloud Sync</button>';
 document.body.append(root);
 const panel=root.querySelector("#txCloudPanel"),status=root.querySelector("#txCloudStatus"),list=root.querySelector("#txCloudList"),toggle=root.querySelector("#txCloudToggle");
 const say=(message,error=false)=>{status.textContent=message;status.style.color=error?"#ffb7c6":"#b9f4d0";};
 toggle.onclick=()=>{panel.classList.toggle("open");toggle.setAttribute("aria-expanded",String(panel.classList.contains("open")));if(panel.classList.contains("open"))refresh();};
 async function refresh(){
  say("Loading your cloud backups…");list.replaceChildren();
  try{
   const data=await workerRequest({action:"cloud_project_list"}),items=(data.projects||[]).filter(p=>p.tool===tool);
   if(!items.length){say("No cloud backups for this workspace yet.");return;}
   say(items.length+" cloud backup"+(items.length===1?"":"s")+" found.");
   for(const item of items){
    const row=document.createElement("div");row.className="tx-cloud-item";
    const info=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("small");
    title.textContent=item.name||"Untitled project";meta.textContent="Updated "+new Date((item.updatedAt||0)*1000).toLocaleString()+" · Settings only";info.append(title,meta);
    const actions=document.createElement("div");actions.className="tx-cloud-item-actions";
    if(typeof restoreProject==="function"){const restore=document.createElement("button");restore.type="button";restore.textContent="Restore";restore.dataset.restore="true";restore.dataset.projectId=String(item.id||"");restore.setAttribute("aria-label","Restore "+String(item.name||"project")+" as a new local project");restore.onclick=()=>restoreBackup(item);actions.append(restore);}
    const get=document.createElement("button");get.type="button";get.textContent="Download";get.onclick=()=>download(item.id);
    const del=document.createElement("button");del.type="button";del.textContent="Delete";del.onclick=async()=>{if(!confirm("Delete this cloud backup? The local project will not be affected."))return;try{await workerRequest({action:"cloud_project_delete",projectId:item.id});say("Cloud backup deleted.");await refresh();}catch(e){say(e.message||"Could not delete backup.",true);}};
    actions.append(get,del);row.append(info,actions);list.append(row);
   }
  }catch(e){say(e.message||"Could not load cloud backups.",true);}
 }
 async function restoreBackup(item){
  const button=[...list.querySelectorAll("button[data-restore]")].find(b=>b.dataset.projectId===String(item.id||""));
  if(button)button.disabled=true;
  try{
   say("Validating the cloud backup…");
   const result=await workerRequest({action:"cloud_project_get",projectId:item.id});
   if(!result.project||String(result.project.id)!==String(item.id)||result.project.tool!==tool)throw new Error("This backup does not belong to the current workspace.");
   if(!result.manifest)throw new Error("This backup does not include a supported manifest.");
   const projectData=validateManifest(result.manifest,tool);
   const size=Number(result.project.sizeBytes??item.sizeBytes??0);
   if(!Number.isFinite(size)||size<0||size>900*1024)throw new Error("This backup exceeds the supported size limit.");
   if(!confirm("Restore “"+String(item.name||"Untitled project").slice(0,100)+"” as a NEW local project? Existing projects will not be overwritten. Original photos, videos and audio are not included and must be reselected on this device."))return;
   say("Creating a separate local project…");
   const local=await restoreProject(projectData,{cloudProjectId:item.id,name:item.name||"Restored Project",updatedAt:item.updatedAt});
   if(!local||typeof local.id!=="string"||!local.id)throw new Error("The editor did not confirm that the local project was saved.");
   let noticeSaved=true;
   try{await workerRequest({action:"cloud_project_restore_notice",projectId:item.id,tool,restoredProjectId:local.id});}catch(e){noticeSaved=false;}
   say("✓ Restored as “"+String(local.name||item.name||"New project").slice(0,80)+"”. Original media must be reselected."+(noticeSaved?"":" The in-app restore notice will appear after the Worker update is deployed."));
   if(local.openUrl)location.assign(local.openUrl);
  }catch(e){say(e.message||"Could not restore this cloud backup.",true);}
  finally{if(button)button.disabled=false;}
 }
 async function download(id){
  try{
   say("Preparing cloud backup…");const result=await workerRequest({action:"cloud_project_get",projectId:id});
   const payload={service:"TrivexaAI Cloud Project Backup",schema:MANIFEST_SCHEMA,version:1,tool:result.project.tool,project:result.project.projectData,mediaStoredLocally:true,notice:"Original media files are not included. Reselect the source photos, videos or audio when rebuilding this project on another device.",downloadedAt:new Date().toISOString()};
   const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="trivexaai-"+tool+"-"+id+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);say("Backup downloaded. Original media remains local.");
  }catch(e){say(e.message||"Could not download backup.",true);}
 }
 root.querySelector("#txCloudSave").onclick=async()=>{const button=root.querySelector("#txCloudSave");button.disabled=true;try{const current=await getCurrent();if(!current||!current.id)throw new Error("Open or create a project first.");const projectData=clean(current.projectData);if(!projectData||typeof projectData!=="object")throw new Error("Project data could not be prepared.");const serialized=JSON.stringify(projectData);if(new TextEncoder().encode(serialized).byteLength>900*1024)throw new Error("This project is too large for D1 cloud sync. Remove large embedded data and try again.");await workerRequest({action:"cloud_project_save",projectId:String(current.id),tool,name:String(current.name||"Untitled Project"),projectData});say("✓ Cloud backup saved. Local media was not uploaded.");await refresh();}catch(e){say(e.message||"Cloud backup could not be saved.",true);}finally{button.disabled=false;}};
 root.querySelector("#txCloudRefresh").onclick=refresh;
}
