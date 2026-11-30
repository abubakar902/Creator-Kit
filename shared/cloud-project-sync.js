const TOOL_LABELS={"photo-editor":"Photo Editor","video-studio":"Video Studio","shorts-maker":"AI Shorts Maker"};
function clean(value,seen=new WeakSet()){
 if(value===null||typeof value==="string"||typeof value==="boolean")return value;
 if(typeof value==="number")return Number.isFinite(value)?value:null;
 if(typeof value==="bigint"||typeof value==="function"||typeof value==="undefined")return undefined;
 if(value instanceof Blob)return {__localMedia:true,name:value.name||"",type:value.type||"",size:value.size||0};
 if(value instanceof ArrayBuffer||ArrayBuffer.isView(value))return {__localMedia:true,type:"binary-media"};
 if(typeof value!=="object")return undefined;
 if(seen.has(value))return "[Circular]";
 seen.add(value);
 let out;
 if(Array.isArray(value))out=value.map(v=>clean(v,seen));
 else{out={};for(const [k,v] of Object.entries(value)){if(k==="ownerUid"||k==="video"||k==="blob"||k==="thumbnail"||k==="previewUrl")continue;const c=clean(v,seen);if(c!==undefined)out[k]=c;}}
 seen.delete(value);return out;
}
export function mountCloudProjectSync({tool,workerRequest,getCurrent}){
 if(!TOOL_LABELS[tool]||typeof workerRequest!=="function"||typeof getCurrent!=="function")return;
 if(document.getElementById("txCloudSync"))return;
 const style=document.createElement("style");style.textContent=`
 #txCloudSync{position:fixed;right:18px;bottom:18px;z-index:99999;font:13px/1.45 Inter,system-ui,sans-serif;color:#f7f2ff}
 #txCloudSync button{font:inherit;cursor:pointer}
 #txCloudToggle{border:1px solid #8064c9;border-radius:12px;padding:11px 15px;background:linear-gradient(110deg,#4932a0,#7b35a9);color:#fff;font-weight:750;box-shadow:0 8px 28px #0008}
 #txCloudPanel{display:none;width:min(360px,calc(100vw - 32px));max-height:65vh;overflow:auto;margin-bottom:9px;padding:15px;border:1px solid #51416e;border-radius:15px;background:#171525;box-shadow:0 15px 50px #000b}
 #txCloudPanel.open{display:block}#txCloudPanel h3{margin:0 0 5px;font-size:16px}#txCloudPanel p{color:#c4bbd8;margin:6px 0 12px;font-size:12px}
 #txCloudActions{display:flex;gap:7px;flex-wrap:wrap}#txCloudActions button,.tx-cloud-item button{border:1px solid #51436e;border-radius:8px;background:#29233d;color:#fff;padding:8px 10px;font-weight:650}
 #txCloudSave{background:#6842c4!important;border-color:#8f6be0!important}#txCloudStatus{min-height:18px;margin-top:10px;color:#b9f4d0;font-size:12px}
 .tx-cloud-item{display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid #393149;padding:9px 0}
 .tx-cloud-item strong{display:block;font-size:12px}.tx-cloud-item small{display:block;color:#aaa0bd;font-size:10px}
 `;document.head.append(style);
 const root=document.createElement("div");root.id="txCloudSync";root.innerHTML='<div id="txCloudPanel" role="dialog" aria-label="Cloud project backups"><h3>Cloud Project Sync</h3><p>Back up project settings and editing structure to your account. Original photos and videos stay on this device. On another device, reselect the source media.</p><div id="txCloudActions"><button id="txCloudSave" type="button">↑ Save Current Project</button><button id="txCloudRefresh" type="button">Refresh List</button></div><div id="txCloudStatus" role="status" aria-live="polite"></div><div id="txCloudList"></div></div><button id="txCloudToggle" type="button">☁ Cloud Sync</button>';
 document.body.append(root);
 const panel=root.querySelector("#txCloudPanel"),status=root.querySelector("#txCloudStatus"),list=root.querySelector("#txCloudList");
 const say=(message,error=false)=>{status.textContent=message;status.style.color=error?"#ffb7c6":"#b9f4d0";};
 root.querySelector("#txCloudToggle").onclick=()=>{panel.classList.toggle("open");if(panel.classList.contains("open"))refresh();};
 async function refresh(){say("Loading your cloud backups…");list.replaceChildren();try{const data=await workerRequest({action:"cloud_project_list"});const items=(data.projects||[]).filter(p=>p.tool===tool);if(!items.length){say("No cloud backups for this workspace yet.");return;}say(items.length+" cloud backup"+(items.length===1?"":"s")+" found.");for(const item of items){const row=document.createElement("div");row.className="tx-cloud-item";const info=document.createElement("div");const title=document.createElement("strong");title.textContent=item.name||"Untitled project";const meta=document.createElement("small");meta.textContent="Updated "+new Date((item.updatedAt||0)*1000).toLocaleString()+" · Settings only";info.append(title,meta);const actions=document.createElement("div");const get=document.createElement("button");get.type="button";get.textContent="Download";get.onclick=()=>download(item.id);const del=document.createElement("button");del.type="button";del.textContent="Delete";del.onclick=async()=>{if(!confirm("Delete this cloud backup? The local project will not be affected."))return;try{await workerRequest({action:"cloud_project_delete",projectId:item.id});say("Cloud backup deleted.");await refresh();}catch(e){say(e.message||"Could not delete backup.",true);}};actions.append(get,del);row.append(info,actions);list.append(row);}}catch(e){say(e.message||"Could not load cloud backups.",true);}}
 async function download(id){try{say("Preparing cloud backup…");const result=await workerRequest({action:"cloud_project_get",projectId:id});const payload={service:"TrivexaAI Cloud Project Backup",version:1,tool:result.project.tool,project:result.project.projectData,mediaStoredLocally:true,notice:"Original media files are not included. Reselect the source photos/videos when rebuilding this project on another device.",downloadedAt:new Date().toISOString()};const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="trivexaai-"+tool+"-"+id+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);say("Backup downloaded. Original media remains local.");}catch(e){say(e.message||"Could not download backup.",true);}}
 root.querySelector("#txCloudSave").onclick=async()=>{const button=root.querySelector("#txCloudSave");button.disabled=true;try{const current=await getCurrent();if(!current||!current.id)throw new Error("Open or create a project first.");const projectData=clean(current.projectData);const serialized=JSON.stringify(projectData);if(new TextEncoder().encode(serialized).byteLength>900*1024)throw new Error("This project is too large for D1 cloud sync. Remove large embedded data and try again.");await workerRequest({action:"cloud_project_save",projectId:String(current.id),tool,name:String(current.name||"Untitled Project"),projectData});say("✓ Cloud backup saved. Local media was not uploaded.");await refresh();}catch(e){say(e.message||"Cloud backup could not be saved.",true);}finally{button.disabled=false;}};
 root.querySelector("#txCloudRefresh").onclick=refresh;
}
