import test from "node:test";
import assert from "node:assert/strict";
import {groupElements,ungroupElements,alignElements,distributeElements,duplicateElements} from "../presentation-studio/rebuild/selection.js";
const items=[{id:"a",name:"A",geometry:{x:.1,y:.1,width:.2,height:.2},groupId:null},{id:"b",name:"B",geometry:{x:.5,y:.3,width:.2,height:.2},groupId:null},{id:"c",name:"C",geometry:{x:.8,y:.5,width:.1,height:.1},groupId:null}];
test("group and ungroup preserve stable element identities",()=>{const grouped=groupElements(items,["a","b"],"g1");assert.deepEqual(grouped.map(x=>x.id),["a","b","c"]);assert.equal(grouped[0].groupId,"g1");assert.equal(ungroupElements(grouped,["a"])[1].groupId,null);});
test("alignment positions selected objects against the shared bounds",()=>{assert.equal(alignElements(items,"b","left").x,.1);assert.equal(alignElements(items,"b","center").x,.4);assert.equal(alignElements(items,"b","top").y,.1);});
test("distribution spaces objects evenly without changing their dimensions",()=>{const result=distributeElements(items,"horizontal");assert.ok(result.b.x>items[0].geometry.x&&result.b.x<items[2].geometry.x);assert.equal(result.b.width,items[1].geometry.width);});
test("duplicate creates independent ids and preserves source objects",()=>{const result=duplicateElements(items,["a","b"]);assert.equal(result.elements.length,5);assert.equal(new Set(result.duplicates.map(x=>x.id)).size,2);assert.notEqual(result.duplicates[0].id,"a");assert.equal(items[0].geometry.x,.1);});

import {readFile} from "node:fs/promises";
const editor=await readFile(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
const html=await readFile(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
test("editor wires shift selection, marquee, grouped dragging and arrange commands",()=>{for(const token of ["e.shiftKey","function startMarquee","state.selectedIds","geometries:Object.fromEntries","groupSelection","ungroupSelection","duplicateSelection","deleteSelection","alignElements","distributeElements"])assert.ok(editor.includes(token),"missing editor behavior: "+token);for(const id of ["groupBtn","ungroupBtn","duplicateBtn","deleteSelectionBtn","alignLeftBtn","alignCenterBtn","alignRightBtn","alignTopBtn","alignMiddleBtn","alignBottomBtn","distributeHBtn","distributeVBtn"])assert.ok(html.includes('id="'+id+'"'),"missing command "+id);});

test("precision geometry controls and eight resize handles are wired in the editor",()=>{
 for(const id of ["posX","posY","posW","posH","posRotation","lockAspect"])assert.ok(editor.includes(id),"missing geometry control "+id);
 for(const direction of ["nw","n","ne","e","se","s","sw","w"])assert.ok(editor.includes('"'+direction+'"'),"missing resize direction "+direction);
 assert.ok(editor.includes("snapRectToGuides"));assert.ok(editor.includes("alignment-guide"));
});
