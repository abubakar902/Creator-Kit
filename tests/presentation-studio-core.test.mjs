import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {normalizeOutline,moveSlide,safeProjectName,normalizeSourceText,isSupportedSourceFile,normalizeAspectRatio,PRESENTATION_TEMPLATES,resolvePptxSlideOrder} from "../presentation-studio/core.js";
test("normalizes outline slide fields and limits slide count",()=>{const slides=normalizeOutline([{heading:"Intro",content:"Welcome"},{title:"Plan",bullets:"- One\n- Two"}]);assert.equal(slides.length,2);assert.equal(slides[0].title,"Intro");assert.equal(slides[1].body,"One\nTwo")});
test("drops empty outline and caps at thirty slides",()=>{assert.equal(normalizeOutline([{title:"",body:""}]).length,0);assert.equal(normalizeOutline(Array.from({length:35},(_,i)=>({title:"Slide "+i}))).length,30)});
test("moves slides without mutating the original",()=>{const input=[{id:"a"},{id:"b"},{id:"c"}];const output=moveSlide(input,0,2);assert.deepEqual(output.map(x=>x.id),["b","c","a"]);assert.deepEqual(input.map(x=>x.id),["a","b","c"])});
test("sanitizes project names",()=>{assert.equal(safeProjectName("  My/Slides: Deck  "),"My-Slides- Deck");assert.equal(safeProjectName(""),"Untitled Presentation")});
test("normalizes imported text documents and applies a safe length cap",()=>{assert.equal(normalizeSourceText("\uFEFFFirst\r\nSecond"),"First\nSecond");assert.equal(normalizeSourceText("abcdef",3),"abc")});
test("only accepts supported local text document extensions",()=>{assert.equal(isSupportedSourceFile("brief.TXT"),true);assert.equal(isSupportedSourceFile("notes.markdown"),true);assert.equal(isSupportedSourceFile("slides.pdf"),false);assert.equal(isSupportedSourceFile("deck.docx"),true);assert.equal(isSupportedSourceFile("slides.pptx"),true)});
test("provides the approved presentation structures",()=>{assert.deepEqual(PRESENTATION_TEMPLATES,["general","pitch","lesson","report","product","portfolio"])});
test("normalizes supported presentation slide sizes and defaults invalid values",()=>{assert.equal(normalizeAspectRatio("4:3"),"4:3");assert.equal(normalizeAspectRatio("9:16"),"9:16");assert.equal(normalizeAspectRatio("16:9"),"16:9");assert.equal(normalizeAspectRatio("wide"),"16:9");assert.equal(normalizeAspectRatio(null),"16:9")});

test("follows presentation relationships for imported PPTX slide order",()=>{const p='<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId9"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>';const r='<Relationships><Relationship Id="rId2" Target="slides/slide3.xml"/><Relationship Id="rId9" Target="slides/slide1.xml"/></Relationships>';assert.deepEqual(resolvePptxSlideOrder(p,r,["ppt/slides/slide1.xml","ppt/slides/slide3.xml"]),["ppt/slides/slide1.xml","ppt/slides/slide3.xml"])});
test("falls back to numeric slide order when PPTX relationships are missing",()=>{assert.deepEqual(resolvePptxSlideOrder("","",["ppt/slides/slide10.xml","ppt/slides/slide2.xml"]),["ppt/slides/slide2.xml","ppt/slides/slide10.xml"])});

test("keeps editor title/body anchors and prepares print output from rendered slides",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 assert.match(styles,/\.slide-canvas h2\{top:35%;max-height:34%;z-index:2\}/);
 assert.match(styles,/\.slide-canvas p\{top:54%;max-height:48%;z-index:2\}/);
 assert.match(app,/window\.getComputedStyle\(source\)/);
 assert.match(app,/source\.cloneNode\(true\)/);
 assert.match(app,/clone\.outerHTML/);
 assert.match(app,/w\.document\.fonts\?\.ready/);
});

test("builds PDF pages from cloned editor slides with computed styles instead of a separate layout",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 assert.match(app,/const inlineTreeStyles=\(source,clone\)=>/);
 assert.match(app,/window\.getComputedStyle\(source\)/);
 assert.match(app,/const source=\$\("slideCanvas"\),clone=source\.cloneNode\(true\)/);
 assert.match(app,/clone\.querySelectorAll\("\.studio-resize-handle"\)/);
 assert.match(app,/clone\.outerHTML/);
 assert.match(app,/selected=originalSelected;renderEditor\(\)/);
});

test("keeps the previous PDF print renderer and exports PNG from the rendered slide preview",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 assert.match(app,/const esc=v=>String\(v\?\?""\)/);
 assert.match(app,/async function exportCurrentSlidePng\(\)/);
 assert.match(app,/new XMLSerializer\(\)\.serializeToString\(clone\)/);
 assert.match(app,/foreignObject/);
 assert.match(app,/clone\.querySelectorAll\("\.studio-resize-handle"\)/);
 assert.match(styles,/\.slide-canvas h2\{top:35%;max-height:34%;z-index:2\}/);
});
