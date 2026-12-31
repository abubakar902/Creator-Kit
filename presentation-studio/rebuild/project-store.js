import {migrateOwnedProjects,openRebuildProjectDatabase,LEGACY_PRESENTATION_DB} from "./project-migration.js";

export async function openAccountProjectStore(ownerUid,premiumAccess){
  if(!ownerUid||premiumAccess!==true)throw new Error("Verified Premium Projects access is required.");
  const db=await openRebuildProjectDatabase();
  let migration={scanned:0,owned:0,results:[]};
  if(typeof indexedDB.databases==="function"){
    const known=await indexedDB.databases();
    if(known.some(item=>item.name===LEGACY_PRESENTATION_DB)){
      const source=await new Promise((resolve,reject)=>{
        const request=indexedDB.open(LEGACY_PRESENTATION_DB);
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error||new Error("Could not open existing presentation projects."));
        request.onblocked=()=>reject(new Error("Close the old Presentation Studio tab before migrating projects."));
      });
      try{
        if(source.objectStoreNames.contains("projects"))migration=await migrateOwnedProjects({sourceDb:source,targetDb:db,ownerUid,premiumAccess});
      }finally{source.close();}
    }
  }
  return {db,migration};
}
function transaction(db,mode,operation){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("projects",mode),store=tx.objectStore("projects");
    let request;
    try{request=operation(store);}catch(error){reject(error);return;}
    tx.oncomplete=()=>resolve(request?.result);
    tx.onerror=()=>reject(tx.error||new Error("Presentation storage failed."));
    tx.onabort=()=>reject(tx.error||new Error("Presentation storage was cancelled."));
  });
}
export function listAccountProjects(db,ownerUid){
  return transaction(db,"readonly",store=>store.getAll()).then(items=>(items||[]).filter(item=>item?.ownerUid===ownerUid).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)));
}
export function saveAccountProject(db,project,ownerUid){
  if(!project||!ownerUid||project.ownerUid!==ownerUid)throw new Error("This presentation does not belong to the signed-in account.");
  const copy=typeof structuredClone==="function"?structuredClone(project):JSON.parse(JSON.stringify(project));
  copy.updatedAt=Date.now();
  return transaction(db,"readwrite",store=>store.put(copy));
}
export function loadAccountProject(db,projectId,ownerUid){
  return transaction(db,"readonly",store=>store.get(projectId)).then(project=>{
    if(!project||project.ownerUid!==ownerUid)throw new Error("Presentation not found for this account.");
    return project;
  });
}
export function deleteAccountProject(db,projectId,ownerUid){
  return loadAccountProject(db,projectId,ownerUid).then(()=>transaction(db,"readwrite",store=>store.delete(projectId)));
}
