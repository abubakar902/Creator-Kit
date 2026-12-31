import {migrateOwnedProjects,openRebuildProjectDatabase,LEGACY_PRESENTATION_DB} from "./project-migration.js";

export function openExistingLegacyDatabase(){
  return new Promise((resolve,reject)=>{
    const canEnumerate=typeof indexedDB.databases==="function";
    const openKnown=async()=>{
      if(canEnumerate){
        const known=await indexedDB.databases();
        if(!known.some(item=>item.name===LEGACY_PRESENTATION_DB))return null;
      }
      return new Promise((done,fail)=>{
        const request=indexedDB.open(LEGACY_PRESENTATION_DB);
        request.onupgradeneeded=()=>{
          // If databases() is unavailable, opening a missing DB would create it.
          // Abort that upgrade so a fresh empty legacy database is never left behind.
          if(!canEnumerate){try{request.transaction.abort();}catch(error){fail(error);}}
        };
        request.onsuccess=()=>done(request.result);
        request.onerror=()=>{
          if(!canEnumerate&&request.error?.name==="AbortError")done(null);
          else fail(request.error||new Error("Could not open existing presentation projects."));
        };
        request.onblocked=()=>fail(new Error("Close the old Presentation Studio tab before migrating projects."));
      });
    };
    openKnown().then(resolve,reject);
  });
}

export async function openAccountProjectStore(ownerUid,premiumAccess){
  if(!ownerUid||premiumAccess!==true)throw new Error("Verified Premium Projects access is required.");
  const db=await openRebuildProjectDatabase();
  let migration={scanned:0,owned:0,results:[]};
  const source=await openExistingLegacyDatabase();
  if(source){
    try{
      if(source.objectStoreNames.contains("projects"))migration=await migrateOwnedProjects({sourceDb:source,targetDb:db,ownerUid,premiumAccess});
    }finally{source.close();}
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
