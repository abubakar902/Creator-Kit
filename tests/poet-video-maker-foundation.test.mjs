import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const html=read("poet-video-maker/index.html");
const css=read("poet-video-maker/studio.css");
const js=read("poet-video-maker/studio.js");
const docs=read("poet-video-maker/README.md");
test("studio shell includes core creator workspace regions",()=>{
 for(const id of ["workspace","stateScreen"])assert.match(html,new RegExp('id="'+id+'"'));
 for(const label of ["Templates","LIVE PREVIEW","Timeline","PROJECT DETAILS"])assert.ok(html.includes(label),label);
});
test("studio uses existing authenticated server access capability",()=>{
 assert.match(js,/getAccountProfile/);
 assert.match(js,/profile\?\.access\?\.videoStudio!==true/);
 assert.doesNotMatch(js,/localStorage|sessionStorage|role\s*===/);
});
test("studio is responsive and supports reduced motion",()=>{
 assert.match(css,/@media\(max-width:760px\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});
test("phase one does not claim unfinished editing or export features",()=>{
 assert.match(docs,/No rendering, upload, media persistence, or export functionality is claimed/);
 assert.match(html,/Coming next|PHASE 4/);
});
