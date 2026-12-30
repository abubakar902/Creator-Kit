import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const html=await readFile(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../presentation-studio/rebuild/editor.css",import.meta.url),"utf8");
const js=await readFile(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
test("new editor shell is isolated from the current production entry point",()=>{
 assert.match(html,/\.\/editor\.js/);assert.doesNotMatch(html,/src=["']\.\/\.\.\/app\.js/);
});
test("editor shell contains slide rail, canvas and contextual inspector",()=>{
 for(const id of ["slideList","slideCanvas","inspectorContent","addTextBtn","addShapeBtn","addChartBtn"])assert.match(html,new RegExp('id="'+id+'"'));
});
test("editor shell exposes accessible navigation and responsive layout",()=>{
 assert.match(html,/aria-label="Slides"/);assert.match(html,/aria-label="Properties inspector"/);assert.match(css,/@media\(max-width:680px\)/);
});
test("editor preview uses the new document, geometry and history engines",()=>{
 assert.match(js,/createPresentation/);assert.match(js,/resizeRect/);assert.match(js,/DocumentHistory/);
});
test("editor shell does not wire a live backend or production storage",()=>{
 assert.doesNotMatch(js,/firebase|fetch\(|indexedDB|localStorage|workers\.dev/i);
});
