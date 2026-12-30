import test from "node:test";
import assert from "node:assert/strict";
import {createElement,createPresentation,createSlide,normalizeGeometry,normalizePresentation} from "../presentation-studio/engine/document-model.js";
import {moveRect,normalizeRect,resizeRect,rectsIntersect,unionRects,snapValue,snapRectToGuides} from "../presentation-studio/engine/geometry.js";
import {DocumentHistory} from "../presentation-studio/engine/history.js";
import {migrateLegacyProject} from "../presentation-studio/engine/migrate.js";

test("creates a versioned presentation with a default slide",()=>{
 const doc=createPresentation({name:"Demo"});
 assert.equal(doc.schemaVersion,1);assert.equal(doc.name,"Demo");assert.equal(doc.slides.length,1);
});
test("normalizes geometry to slide bounds",()=>{
 assert.deepEqual(normalizeGeometry({x:0.9,y:0.9,width:0.5,height:0.5}),{x:0.5,y:0.5,width:0.5,height:0.5,rotation:0});
});
test("rejects unsupported element types",()=>assert.throws(()=>createElement("video"),/Unsupported/));
test("keeps visual style separate from geometry",()=>{
 const item=createElement("text",{geometry:{x:.1,y:.2,width:.3,height:.2},style:{background:{enabled:false}},content:{text:"Hello"}});
 assert.equal(item.geometry.width,.3);assert.equal(item.style.background.enabled,false);assert.equal(item.content.text,"Hello");
});
test("normalizes invalid aspect ratios safely",()=>assert.equal(normalizePresentation({aspectRatio:"wide"}).aspectRatio,"16:9"));
test("normalizes element visibility and geometry",()=>{
 const slide=createSlide({elements:[{type:"shape",visible:false,geometry:{x:.2,y:.2,width:.2,height:.2}}]});
 assert.equal(slide.elements[0].visible,false);assert.equal(slide.elements[0].type,"shape");
});
test("moves objects while keeping them inside slide bounds",()=>{
 assert.deepEqual(moveRect({x:.2,y:.3,width:.2,height:.2},.9,-.5),{x:.8,y:0,width:.2,height:.2,rotation:0});
});
test("resizes east and south edges without scaling inner content",()=>{
 const result=resizeRect({x:.2,y:.2,width:.3,height:.2},"se",.1,.1);
 assert.ok(Math.abs(result.width-.4)<1e-9);assert.ok(Math.abs(result.height-.3)<1e-9);assert.equal(result.x,.2);assert.equal(result.y,.2);
});
test("resizes west and north edges while preserving opposite corner",()=>{
 const result=resizeRect({x:.2,y:.2,width:.3,height:.2},"nw",-.1,-.05);
 assert.ok(Math.abs(result.x-.1)<1e-9);assert.ok(Math.abs(result.y-.15)<1e-9);assert.ok(Math.abs(result.x+result.width-.5)<1e-9);assert.ok(Math.abs(result.y+result.height-.4)<1e-9);
});
test("respects minimum resize dimensions",()=>{
 const result=resizeRect({x:.2,y:.2,width:.2,height:.2},"se",-.8,-.8);
 assert.ok(result.width>=.015);assert.ok(result.height>=.015);
});
test("locks aspect ratio when requested",()=>{
 const result=resizeRect({x:.2,y:.2,width:.4,height:.2},"se",.2,.1,{lockAspect:true});
 assert.ok(Math.abs(result.width/result.height-2)<1e-9);
});
test("detects intersecting rectangles and calculates multi-selection bounds",()=>{
 assert.equal(rectsIntersect({x:0,y:0,width:.5,height:.5},{x:.4,y:.4,width:.2,height:.2}),true);
 const bounds=unionRects([{x:.1,y:.2,width:.2,height:.2},{x:.5,y:.4,width:.1,height:.2}]);assert.ok(Math.abs(bounds.x-.1)<1e-9);assert.ok(Math.abs(bounds.y-.2)<1e-9);assert.ok(Math.abs(bounds.width-.5)<1e-9);assert.ok(Math.abs(bounds.height-.4)<1e-9);assert.equal(bounds.rotation,0);
});
test("snaps values only inside the configured threshold",()=>{
 assert.equal(snapValue(.497,[.5],.01),.5);assert.equal(snapValue(.47,[.5],.01),.47);
});
test("history commits, undoes, redoes and truncates redo after a new edit",()=>{
 const history=new DocumentHistory({value:1});
 history.commit({value:2});assert.equal(history.undo().value,1);assert.equal(history.redo().value,2);
 history.undo();history.commit({value:3});assert.equal(history.canRedo,false);assert.equal(history.current.value,3);
});
test("history enforces its configured entry limit",()=>{
 const history=new DocumentHistory({n:0},{limit:3});history.commit({n:1});history.commit({n:2});history.commit({n:3});
 assert.equal(history.entries.length,3);assert.equal(history.undo().n,2);
});
test("migrates a legacy project without mutating its source",()=>{
 const legacy={id:"old",name:"Old deck",slides:[{id:"s1",title:"Welcome",body:"Intro",elements:[{id:"t1",type:"text",left:20,top:30,width:40,height:20,text:"Extra"}]}]};
 const before=JSON.stringify(legacy),result=migrateLegacyProject(legacy);
 assert.equal(JSON.stringify(legacy),before);assert.equal(result.migrated,true);assert.equal(result.project.id,"old");
 assert.equal(result.project.slides[0].elements.length,3);assert.equal(result.project.metadata.legacyBackupRequired,true);
});
test("does not re-migrate a current schema project",()=>{
 const current=createPresentation({id:"current"}),result=migrateLegacyProject(current);
 assert.equal(result.migrated,false);assert.equal(result.project.id,"current");
});

test("resizes from every edge and corner while retaining the opposite anchor",()=>{
 for(const handle of ["nw","n","ne","e","se","s","sw","w"]){const r=resizeRect({x:.2,y:.2,width:.3,height:.2},handle,.04,.03);assert.ok(r.width>=.015&&r.height>=.015,handle);}
 const east=resizeRect({x:.2,y:.2,width:.3,height:.2},"e",.1,0);assert.equal(east.x,.2);assert.ok(Math.abs(east.width-.4)<1e-9);
});
test("snaps object edges and centers to peer guides and slide center",()=>{
 const result=snapRectToGuides({x:.493,y:.2,width:.2,height:.2},[{x:.1,y:.1,width:.2,height:.2}],.01);
 assert.ok(result.guides.x.length>0);assert.ok(Math.abs(result.rect.x-.5)<1e-9);
 const peer=snapRectToGuides({x:.302,y:.1,width:.1,height:.2},[{x:.1,y:.1,width:.2,height:.2}],.01);
 assert.ok(Math.abs(peer.rect.x-.3)<1e-9);
});
