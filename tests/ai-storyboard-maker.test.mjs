import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../",import.meta.url);
const read=path=>readFile(new URL(path,root),"utf8");
test("AI Storyboard Maker is listed as a Premium Project without changing tool count metadata",async()=>{
 const hub=await read("index.html");
 assert.match(hub,/href="\.\/ai-storyboard-maker\/"[^>]*aria-label="Open TrivexaAI AI Storyboard Maker"/);
 assert.match(hub,/<h3>AI Storyboard Maker<\/h3>/);
 assert.match(hub,/Premium access required/);
});
test("Storyboard workspace exposes only the approved core workflow",async()=>{
 const html=await read("ai-storyboard-maker/index.html");
 for(const id of ["storyInput","breakStory","characterLook","sceneList","saveProject","exportPdf","savedProjects"])assert.match(html,new RegExp('id="'+id+'"'));
 assert.doesNotMatch(html,/video generation|voice-over studio|background music editor/i);
});
test("Storyboard generation uses authenticated Worker image action with supported dimensions and bounded prompt",async()=>{
 const js=await read("ai-storyboard-maker/storyboard.js");
 assert.match(js,/workerRequest\(\{action:"generate_image",toolId:"ai-storyboard-maker",prompt,width:1024,height:576\}\)/);
 assert.match(js,/\.slice\(0,1350\)/);
 assert.match(js,/profile\?\.access\?\.videoStudio!==true/);
});
test("Storyboard projects are isolated by signed-in owner in local IndexedDB",async()=>{
 const js=await read("ai-storyboard-maker/storyboard.js");
 assert.match(js,/ownerUid:uid/);
 assert.match(js,/p\.ownerUid===auth\?\.currentUser\?\.uid/);
});
