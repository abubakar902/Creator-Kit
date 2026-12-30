import test from "node:test";
import assert from "node:assert/strict";
import {migrateLegacyProject} from "../presentation-studio/engine/migrate.js";
import {prepareProjectMigration,canRollbackMigratedProject,rollbackMigratedProjectRecord} from "../presentation-studio/rebuild/project-migration.js";

const legacy={id:"old-project-1",ownerUid:"user-a",name:"Legacy deck",topic:"A topic",createdAt:10,updatedAt:20,settings:{aspectRatio:"4:3",theme:"ocean",audience:"Students"},slides:[{id:"s1",title:"Welcome",body:"A clear introduction.",style:{background:"#142b49",textColor:"#f0f7ff",fontSize:40,bodyFontSize:18,alignment:"center"},notes:"Presenter note",imageData:"data:image/png;base64,AAAA",elements:[{id:"txt",type:"shape",text:"Editable label",x:12,y:25,width:30,height:15,color:"#ffffff",fontSize:24},{id:"tbl",type:"table",cells:[["Name","Score"],["A","9"]],x:10,y:50,width:40,height:20},{id:"chart",type:"chart",labels:["A","B"],values:[2,4],x:50,y:50,width:40,height:30}]}]};

test("legacy migration preserves project identity, ownership, settings and slide content",()=>{
 const {project,migrated,sourceVersion}=migrateLegacyProject(legacy);
 assert.equal(migrated,true);assert.equal(sourceVersion,0);assert.equal(project.id,legacy.id);assert.equal(project.ownerUid,"user-a");assert.equal(project.aspectRatio,"4:3");
 assert.equal(project.slides[0].name,"Welcome");assert.equal(project.slides[0].speakerNotes,"Presenter note");
 assert.equal(project.slides[0].elements.length,5);
 assert.equal(project.slides[0].elements[0].content.text,"Welcome");
 assert.equal(project.slides[0].elements[1].style.fontSize,18);
 assert.equal(project.slides[0].elements[2].content.text,"Editable label");
 assert.deepEqual(project.slides[0].elements[3].content.headers,["Name","Score"]);
 assert.deepEqual(project.slides[0].elements[4].content.values,[2,4]);
 assert.equal(project.slides[0].elements[5-1].content.src,undefined);
 assert.equal(project.slides[0].elements[4].content.src,undefined);
 assert.equal(project.slides[0].elements[4].type,"chart");
 assert.equal(project.slides[0].elements[5-1].type,"chart");
 assert.ok(project.slides[0].elements.some(item=>item.type==="image"&&item.content.src===legacy.slides[0].imageData));
});

test("migration refuses projects owned by another account",()=>{
 assert.throws(()=>prepareProjectMigration(legacy,"user-b"),/does not belong/);
});

test("migration creates a complete immutable-source backup before copy is used",()=>{
 const prepared=prepareProjectMigration(legacy,"user-a");
 assert.equal(prepared.status,"ready");assert.equal(prepared.backup.ownerUid,"user-a");
 assert.deepEqual(prepared.backup.originalProject,legacy);
 assert.equal(prepared.project.metadata.migration.backupId,prepared.backup.id);
 prepared.project.slides[0].name="Changed";
 assert.equal(prepared.backup.originalProject.slides[0].title,"Welcome");
});

test("rollback requires the same account and matching backup, and retains original payload",()=>{
 const prepared=prepareProjectMigration(legacy,"user-a");
 assert.equal(canRollbackMigratedProject(prepared.project,prepared.backup,"user-a"),true);
 assert.equal(canRollbackMigratedProject(prepared.project,prepared.backup,"user-b"),false);
 const result=rollbackMigratedProjectRecord(prepared.project,prepared.backup,"user-a");
 assert.equal(result.status,"rolled-back");assert.deepEqual(result.restoredProject,legacy);
 assert.throws(()=>rollbackMigratedProjectRecord(prepared.project,prepared.backup,"user-b"),/does not belong/);
});

test("current-schema projects are not migrated or backed up again",()=>{
 const current={...migrateLegacyProject(legacy).project,schemaVersion:1};
 const prepared=prepareProjectMigration(current,"user-a");
 assert.equal(prepared.status,"already-current");assert.equal(prepared.backup,null);
});
