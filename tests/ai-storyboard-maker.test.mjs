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
 assert.ok(js.includes("p.ownerUid===uid"));
});

test("Storyboard scene breakdown calls the dedicated Gemini-only Worker action",async()=>{
 const js=await read("ai-storyboard-maker/storyboard.js");
 const worker=await read("cloudflare-worker/trivexaai-worker-auth.js");
 assert.match(js,/action:"storyboard_breakdown",toolId:"ai-storyboard-maker"/);
 assert.match(worker,/if \(body\.action === "storyboard_breakdown"\)/);
 assert.match(worker,/gemini-3\.5-flash-lite/);
 assert.doesNotMatch(worker.slice(worker.indexOf("// AI STORYBOARD BREAKDOWN"),worker.indexOf("// AI IMAGE GENERATOR")),/gemini-3\.1-flash-lite/);
 assert.match(worker,/ADVANCED_ACTIONS[\s\S]*storyboard_breakdown/);
 assert.match(worker,/GEMINI_API_KEY/);
 assert.match(worker,/INVALID_STORY/);
 assert.match(worker,/STORYBOARD_BREAKDOWN_FAILED/);
});
test("Storyboard breakdown validates and bounds generated scene data",async()=>{
 const worker=await read("cloudflare-worker/trivexaai-worker-auth.js");
 assert.match(worker,/story\.length > 12000/);
 assert.match(worker,/value\.scenes\.length>30/);
 assert.ok(worker.includes("if(scenes.some(scene=>!scene.description)) throw new Error"));
});

test("Storyboard dashboard stays hidden until Premium access verification and saved-project initialization finish",async()=>{
 const html=await read("ai-storyboard-maker/index.html");
 const css=await read("ai-storyboard-maker/storyboard.css");
 const js=await read("ai-storyboard-maker/storyboard.js");
 assert.match(html,/<main id="workspace" class="workspace" hidden>/);
 assert.match(css,/\[hidden\]\{display:none!important\}/);
 assert.match(js,/async function boot\(\)\{\$\("workspace"\)\.hidden=true/);
 assert.match(js,/await withTimeout\(getAccountProfile\(\),15000/);
 assert.ok(js.indexOf("await refreshSaved();")<js.indexOf('$("workspace").hidden=false'));
 assert.ok(js.indexOf('$("workspace").hidden=false')<js.indexOf('$("stateScreen").hidden=true'));
 assert.match(js,/retryAccess/);
});

test("Storyboard puts scene creation after character look and provides a dedicated generated-image preview",async()=>{
 const html=await read("ai-storyboard-maker/index.html");
 const js=await read("ai-storyboard-maker/storyboard.js");
 const css=await read("ai-storyboard-maker/storyboard.css");
 assert.ok(html.indexOf('id="characterLook"')<html.indexOf('id="breakStory"'));
 assert.match(html,/<dialog id="imagePreview"/);
 assert.match(html,/id="previewImage"/);
 assert.match(js,/function openPreview\(scene\)/);
 assert.match(js,/act==="preview"/);
 assert.match(js,/scene\.isGenerating=true;render\(\)/);
 assert.match(js,/scene\.isGenerating\?"Generating…":"Generate image"/);
 assert.match(js,/scene\.isGenerating=false;render\(\)/);
 assert.match(css,/\.image-loading-mark/);
 assert.match(css,/\.preview-dialog/);
});
