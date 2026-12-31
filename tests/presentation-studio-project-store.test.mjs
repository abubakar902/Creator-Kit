import test from "node:test";
import assert from "node:assert/strict";
import {listAccountProjects,saveAccountProject,loadAccountProject,deleteAccountProject,openExistingLegacyDatabase} from "../presentation-studio/rebuild/project-store.js";

function memoryDb(seed=[]){
 const records=new Map(seed.map(item=>[item.id,structuredClone(item)]));
 return {records,transaction(_storeName,mode){
  const tx={mode,objectStore(){return {
   getAll(){const request={result:[...records.values()].map(item=>structuredClone(item))};queueMicrotask(()=>request.onsuccess?.());return request;},
   get(id){const request={result:records.has(id)?structuredClone(records.get(id)):undefined};queueMicrotask(()=>request.onsuccess?.());return request;},
   put(value){records.set(value.id,structuredClone(value));return {result:value.id};},
   delete(id){records.delete(id);return {result:undefined};}
  };}};
  queueMicrotask(()=>tx.oncomplete?.());
  return tx;
 }};
}
test("account project storage isolates records by owner",async()=>{
 const db=memoryDb([{id:"a",ownerUid:"user-a",name:"A",updatedAt:1},{id:"b",ownerUid:"user-b",name:"B",updatedAt:2}]);
 assert.deepEqual((await listAccountProjects(db,"user-a")).map(x=>x.id),["a"]);
 await assert.rejects(loadAccountProject(db,"b","user-a"),/not found/);
});
test("saving requires matching ownership and updates stored project",async()=>{
 const db=memoryDb(),project={id:"p1",ownerUid:"user-a",name:"Deck",slides:[]};
 await saveAccountProject(db,project,"user-a");
 assert.equal((await loadAccountProject(db,"p1","user-a")).name,"Deck");
 assert.throws(()=>saveAccountProject(db,{...project,ownerUid:"user-b"},"user-a"),/does not belong/);
});
test("delete is restricted to the owning account",async()=>{
 const db=memoryDb([{id:"p1",ownerUid:"user-a",name:"Deck"}]);
 await assert.rejects(deleteAccountProject(db,"p1","user-b"),/not found/);
 await deleteAccountProject(db,"p1","user-a");
 assert.equal(db.records.has("p1"),false);
});

test("legacy database detection does not create a database when enumeration is unavailable",async()=>{
 const original=globalThis.indexedDB;
 let aborted=false;
 globalThis.indexedDB={open(){const request={error:null,transaction:{abort(){aborted=true;request.error={name:"AbortError"};queueMicrotask(()=>request.onerror?.());}}};queueMicrotask(()=>request.onupgradeneeded?.());return request;}};
 try{
  assert.equal(await openExistingLegacyDatabase(),null);
  assert.equal(aborted,true);
 }finally{globalThis.indexedDB=original;}
});
test("legacy database detection skips absent databases when enumeration is supported",async()=>{
 const original=globalThis.indexedDB;
 globalThis.indexedDB={databases:async()=>[],open(){throw new Error("Should not open an absent database");}};
 try{assert.equal(await openExistingLegacyDatabase(),null);}
 finally{globalThis.indexedDB=original;}
});
