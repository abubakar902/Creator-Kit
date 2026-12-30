import {migrateLegacyProject} from "../engine/migrate.js";

export const LEGACY_PRESENTATION_DB="trivexaai-presentation-studio-v1";
export const REBUILD_PRESENTATION_DB="trivexaai-presentation-studio-rebuild-v1";
export const MIGRATION_BACKUP_STORE="migrationBackups";
const clone=value=>typeof structuredClone==="function"?structuredClone(value):JSON.parse(JSON.stringify(value));

export function prepareProjectMigration(legacyProject,ownerUid){
  if(!ownerUid||typeof ownerUid!=="string")throw new Error("A signed-in account is required before migrating saved presentations.");
  if(!legacyProject||legacyProject.ownerUid!==ownerUid)throw new Error("This presentation does not belong to the signed-in account.");
  const {project,migrated,sourceVersion}=migrateLegacyProject(legacyProject);
  if(!migrated)return {status:"already-current",project,backup:null};
  const backupId=`legacy-backup:${ownerUid}:${String(legacyProject.id)}`;
  project.ownerUid=ownerUid;
  project.metadata={...(project.metadata||{}),migration:{id:"legacy-presentation-v1",status:"complete",backupId,sourceProjectId:String(legacyProject.id),sourceVersion}};
  const backup={id:backupId,ownerUid,sourceProjectId:String(legacyProject.id),sourceVersion,createdAt:Date.now(),originalProject:clone(legacyProject)};
  return {status:"ready",project,backup};
}

export function canRollbackMigratedProject(project,backup,ownerUid){
  return Boolean(project&&backup&&ownerUid&&project.ownerUid===ownerUid&&backup.ownerUid===ownerUid&&project.metadata?.migration?.backupId===backup.id);
}

export function rollbackMigratedProjectRecord(project,backup,ownerUid){
  if(!backup||backup.ownerUid!==ownerUid)throw new Error("The migration backup does not belong to the signed-in account.");
  if(!project)return {status:"already-rolled-back",restoredProject:clone(backup.originalProject)};
  if(!canRollbackMigratedProject(project,backup,ownerUid))throw new Error("Rollback was blocked because the project or account no longer matches this migration backup.");
  return {status:"rolled-back",restoredProject:clone(backup.originalProject),removedProjectId:project.id};
}

export function openRebuildProjectDatabase(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(REBUILD_PRESENTATION_DB,1);
    request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains("projects"))db.createObjectStore("projects",{keyPath:"id"});if(!db.objectStoreNames.contains(MIGRATION_BACKUP_STORE))db.createObjectStore(MIGRATION_BACKUP_STORE,{keyPath:"id"});};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error("Could not open the new presentation project store."));
  });
}

function readAllProjects(db){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("projects","readonly"),request=tx.objectStore("projects").getAll();
    request.onsuccess=()=>resolve(request.result||[]);
    request.onerror=()=>reject(request.error||new Error("Could not read saved presentations."));
    tx.onabort=()=>reject(tx.error||new Error("Could not read saved presentations."));
  });
}

/**
 * Copies only the current user's old projects. The legacy database is read-only:
 * original records are never updated or deleted. Backup + converted copy are
 * committed together in the rebuild database transaction.
 */
export async function migrateOwnedProjects({sourceDb,targetDb,ownerUid,premiumAccess}){
  if(!sourceDb||!targetDb)throw new Error("Both the existing and rebuild project databases are required.");
  if(!ownerUid||typeof ownerUid!=="string")throw new Error("A signed-in account is required before migrating saved presentations.");
  if(premiumAccess!==true)throw new Error("Premium Projects access must be verified before migrating saved presentations.");
  const legacyProjects=await readAllProjects(sourceDb);
  const candidates=legacyProjects.filter(item=>item?.ownerUid===ownerUid);
  const results=[];
  for(const legacy of candidates){
    const prepared=prepareProjectMigration(legacy,ownerUid);
    if(prepared.status==="already-current"){results.push({id:legacy.id,status:"already-current"});continue;}
    const result=await new Promise((resolve,reject)=>{
      const tx=targetDb.transaction(["projects",MIGRATION_BACKUP_STORE],"readwrite");
      const projects=tx.objectStore("projects"),backups=tx.objectStore(MIGRATION_BACKUP_STORE);
      let outcome={id:legacy.id,status:"pending"};
      const projectRequest=projects.get(prepared.project.id),backupRequest=backups.get(prepared.backup.id);
      let projectReady=false,backupReady=false;
      const decide=()=>{
        if(!projectReady||!backupReady)return;
        const existing=projectRequest.result,existingBackup=backupRequest.result;
        if(existing){
          if(existing.ownerUid===ownerUid&&existing.metadata?.migration?.backupId===prepared.backup.id)outcome={id:legacy.id,status:"already-migrated"};
          else outcome={id:legacy.id,status:"conflict"};
          return;
        }
        if(!existingBackup)backups.add(prepared.backup);
        projects.add(prepared.project);
        outcome={id:legacy.id,status:"migrated",backupId:prepared.backup.id};
      };
      projectRequest.onsuccess=()=>{projectReady=true;decide();};
      backupRequest.onsuccess=()=>{backupReady=true;decide();};
      tx.oncomplete=()=>resolve(outcome);
      tx.onerror=()=>reject(tx.error||new Error("Could not save the migration backup and converted presentation."));
      tx.onabort=()=>reject(tx.error||new Error("Presentation migration was cancelled; the original project remains unchanged."));
    });
    results.push(result);
  }
  return {scanned:legacyProjects.length,owned:candidates.length,results};
}

export async function rollbackOwnedProject({targetDb,projectId,ownerUid,premiumAccess}){
  if(!targetDb||!projectId||!ownerUid)throw new Error("A project, account and rebuild database are required for rollback.");
  if(premiumAccess!==true)throw new Error("Premium Projects access must be verified before rolling back a saved presentation.");
  return new Promise((resolve,reject)=>{
    const tx=targetDb.transaction(["projects",MIGRATION_BACKUP_STORE],"readwrite");
    const projects=tx.objectStore("projects"),backups=tx.objectStore(MIGRATION_BACKUP_STORE);
    const projectRequest=projects.get(projectId);
    projectRequest.onerror=()=>reject(projectRequest.error);
    projectRequest.onsuccess=()=>{
      const project=projectRequest.result;
      const backupId=project?.metadata?.migration?.backupId;
      if(!project||project.ownerUid!==ownerUid||!backupId){tx.abort();reject(new Error("Rollback was blocked: this project is not a migrated project owned by the signed-in account."));return;}
      const backupRequest=backups.get(backupId);
      backupRequest.onerror=()=>reject(backupRequest.error);
      backupRequest.onsuccess=()=>{
        const backup=backupRequest.result;
        if(!canRollbackMigratedProject(project,backup,ownerUid)){tx.abort();reject(new Error("The matching migration backup was not found. The migrated project was not changed."));return;}
        projects.delete(projectId);
      };
    };
    tx.oncomplete=()=>resolve({status:"rolled-back",projectId,backupRetained:true,legacySourceRetained:true});
    tx.onerror=()=>reject(tx.error||new Error("Could not roll back the migrated presentation."));
    tx.onabort=()=>reject(tx.error||new Error("Rollback was cancelled."));
  });
}
