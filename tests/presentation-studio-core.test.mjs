import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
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

test("keeps the previous PDF print renderer and exports PNG from the rendered slide preview",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
  const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
  assert.equal((html.match(/<script type="module"/g)||[]).length,1,"Presentation Studio must load app.js exactly once.");
 assert.match(app,/const esc=v=>String\(v\?\?""\)/);
 assert.match(app,/async function exportCurrentSlidePng\(\)/);
 assert.match(app,/source\.getBoundingClientRect\(\)/);
 assert.match(app,/document\.createTreeWalker\(node,NodeFilter\.SHOW_TEXT\)/);
 assert.match(app,/getBoundingClientRect\(\)/);
 assert.match(app,/backgroundImage/);
 assert.match(app,/node\.querySelectorAll\("th,td"\)/);
 assert.match(app,/node\.querySelectorAll\("\.canvas-bar"\)/);
 assert.match(app,/canvas\.toBlob\(value=>value\?resolve\(value\):reject/);
 assert.doesNotMatch(app,/foreignObject/);
 assert.doesNotMatch(app,/embedSafeImage/);
 const pngExport=app.slice(app.indexOf("async function exportCurrentSlidePng"),app.indexOf("\nfunction runDesignCheck()",app.indexOf("async function exportCurrentSlidePng")));
 assert.doesNotMatch(pngExport,/drawSlideElements\(ctx,slide,width,height\)/);
 assert.match(styles,/\.slide-canvas h2\{top:35%;max-height:34%;z-index:2\}/);
});


test("presentation elements support optional background boxes and resize handles",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 assert.match(app,/Show background box/);
 assert.match(app,/item\.box===true/);
 assert.match(app,/item\.backgroundColor/);
 assert.match(app,/Box opacity/);
 assert.match(app,/boxOpacity/);
 assert.match(app,/boxColorWithOpacity/);
 assert.match(app,/opacityRow/);
 assert.match(app,/box:false/);
 assert.match(app,/mode:"content-resize"/);
});


test("styles the presentation box opacity slider as a visible, usable range control",()=>{
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 assert.match(styles,/\.element-opacity-control input\[type="range"\]\{display:block!important/);
 assert.match(styles,/::-webkit-slider-runnable-track/);
 assert.match(styles,/\.element-opacity-control output/);
});


test("slide resize handles resize actual content bounds without scaling an invisible wrapper",()=>{const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");assert.match(app,/Resize content directly/);assert.match(app,/mode:"content-resize"/);assert.match(app,/item\.width=Math\.max\(5,Math\.min\(100-item\.x,p\.width\*factor\)\)/);assert.match(app,/item\.height=Math\.max\(5,Math\.min\(100-item\.y,p\.height\*factor\)\)/);assert.match(app,/item\.fontSize=Math\.max\(10,Math\.min\(160,Math\.round\(p\.fontSize\*factor\)\)\)/);assert.doesNotMatch(app,/mode:"proportional-resize"/);assert.doesNotMatch(app,/chart\.style\.transform="scale\("/);assert.doesNotMatch(app,/item\.contentScale=Math\.max\(50,Math\.min\(200/);});
test("renders visual slide thumbnails with slide styling and element indicators",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 assert.match(app,/function renderSlideThumbnail\(slide,index,ratio\)/);
 assert.match(app,/slide-thumb-preview/);
 assert.match(app,/slide-thumb-title/);
 assert.match(app,/slide-thumb-body/);
 assert.match(app,/slide\.style\|\|\{\}/);
 assert.match(app,/filter\(item=>!item\.hidden\)/);
 assert.match(app,/Contains image/);
 assert.match(app,/renderSlideThumbnail\(item,i,ratio\)/);
 assert.match(styles,/\.slide-thumb-preview/);
 assert.match(styles,/\.slide-thumb-elements/);
 assert.match(styles,/\.slide-thumb-meta/);
});


test("provides coordinated presentation themes and applies them across every slide",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 for(const name of ["midnight","ocean","forest","sunset"]){
  assert.match(app,new RegExp(name+":\\{background:"));
  assert.match(html,new RegExp('data-theme="'+name+'"'));
  assert.match(styles,new RegExp("\.theme-swatch\."+name));
 }
 assert.match(app,/function applyPresentationTheme\(name\)/);
 assert.match(app,/project\.slides\.forEach\(slide=>\{slide\.style=/);
 assert.match(app,/project\.settings\.theme=name/);
 assert.match(app,/syncPresentationThemeButtons\(\)/);
 assert.match(html,/Apply to all slides/);
 assert.match(html,/aria-pressed="true"/);
});


test("provides per-slide body typography controls across preview and exports",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 assert.match(html,/id="slideBodyFontSize"/);assert.match(html,/id="slideBodyLineHeight"/);
 assert.match(app,/style\.bodyFontSize/);assert.match(app,/style\.bodyLineHeight/);
 assert.match(app,/fitSlideText\(body,bodySize/);assert.match(app,/body\.style\.lineHeight=lineHeight/);
 assert.match(app,/bodyFontSize:Number\(\$\("slideBodyFontSize"\)\.value\)/);
 assert.match(app,/pptxTextShape\(3,"Slide body"[\s\S]*bodyLineSpacing/);
 assert.match(app,/--body-line-height:/);assert.match(app,/line-height:var\(--body-line-height\)/);
 assert.match(app,/slideBodyFontSize"\)\.onchange=updateSlideStyle/);assert.match(app,/slideBodyLineHeight"\)\.onchange=updateSlideStyle/);
});


test("offers ready-made slide layouts and applies the selected layout to preview and exports",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 for(const layout of ["standard","title-focus","split","centered","quote","section"]){
  assert.match(app,new RegExp(layout.replace("-","\\-")));
  assert.match(html,new RegExp('value="'+layout+'"'));
 }
 assert.match(html,/id="slideLayout"/);
 assert.match(app,/canvas\.dataset\.layout=layout/);
 assert.match(app,/layout:\$\("slideLayout"\)\.value/);
 assert.match(app,/data-layout="\'\+layout\+\'"/);
 assert.match(app,/layout==="split"/);assert.match(app,/--title-left:/);assert.match(app,/--body-top:/);assert.match(app,/layoutPositions=\{standard:/);
 assert.match(styles,/\.slide-canvas\[data-layout="quote"\]/);
});

test("presentation title Large, XL and XXL sizes are not capped at medium",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 assert.match(app,/fitSlideText\(title,Number\(\$\("slideFontSize"\)\.value\)/);
 assert.doesNotMatch(app,/Math\.min\(32,Number\(style\.fontSize\)\|\|32\)/);
 assert.match(app,/const titleSize=Math\.max\(18,Math\.min\(72,Number\(style\.fontSize\)\|\|32\)\)\*scale/);
});
test("slide layout selector and live slide thumbnails stay synchronized",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 assert.match(app,/\$\("slideLayout"\)\.value=layout/);
 assert.match(app,/active\.replaceWith\(renderSlideThumbnail\(current\(\),selected/);
 assert.match(app,/slideBody.*replaceWith\(renderSlideThumbnail/);
});
test("PNG export includes the actual slide image",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const png=app.slice(app.indexOf("async function exportCurrentSlidePng"),app.indexOf("function runDesignCheck()",app.indexOf("async function exportCurrentSlidePng")));
 assert.match(png,/querySelector\("#canvasImage"\)/);assert.match(png,/ctx\.drawImage\(slideImage/);
});
test("PPTX export preserves object geometry, text formatting, table dimensions and chart labels",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 assert.match(app,/item\.x\?\?12/);assert.match(app,/item\.y\?\?65/);assert.match(app,/item\.width\?\?30/);assert.match(app,/item\.height\?\?15/);
 assert.match(app,/item\.fontSize\)\|\|24\)\*75/);assert.match(app,/item\.labels\|\|\[\]/);
 assert.match(app,/slice\(0,12\),rowCount/);assert.match(app,/slice\(0,12\),max=Math\.max/);
});

test("Presentation Studio uses a rebuilt, accessible three-stage Premium access screen",()=>{
 const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 for(const id of ["verificationTitle","verificationMessage","verificationError","retryVerification"])assert.match(html,new RegExp('id="'+id+'"'));
 for(const label of ["Connect services","Check your account","Unlock workspace"])assert.ok(html.includes(label));
 assert.match(html,/aria-live="polite"/);assert.match(html,/aria-busy="true"/);
 assert.match(html,/showError=/);assert.match(html,/25000/);
 assert.match(app,/function setVerificationStep\(step,title,message\)/);
 assert.match(app,/async function boot\(\)\{const attempt=\+\+bootAttempt/);
 assert.match(app,/\$\("retryVerification"\)\.onclick=\(\)=>void boot\(\)/);
 assert.match(app,/setVerificationStep\(2,"Verifying Premium access"/);
 assert.match(styles,/\.verification-card/);assert.match(styles,/\.verification-step\.complete/);assert.match(styles,/\.verification-error/);
});
test("Presentation Studio loads authentication dynamically and validates app module syntax",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const appPath=new URL("../presentation-studio/app.js",import.meta.url);
 assert.match(app,/const authModuleReady=import\("\.\.\/auth\/auth-client\.js"\)/);
 const result=spawnSync(process.execPath,["--check",appPath.pathname],{encoding:"utf8"});
 assert.equal(result.status,0,result.stderr||result.stdout||"Presentation Studio app.js failed syntax validation.");
});

test("provides editor keyboard shortcuts for save, history, slide duplication, ordering and presenting",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 for(const pattern of [/key==="s"/,/key==="z"/,/key==="y"/,/key==="d"/,/event\.key==="Enter"/,/event\.key==="ArrowUp"/,/event\.key==="ArrowDown"/,/\$\("saveProject"\)\.click\(\)/,/\$\("duplicateSlide"\)\.click\(\)/,/startPresenter\(\)/])assert.match(app,pattern);
 assert.ok(app.includes("restore(history[--historyAt])"));assert.ok(app.includes("restore(history[++historyAt])"));
 assert.match(app,/if\(typing\)return/);
 for(const shortcut of ["Ctrl / ⌘ S","Ctrl / ⌘ Z","Ctrl / ⌘ Y","Ctrl / ⌘ D","Alt ↑ / ↓","Ctrl / ⌘ Enter"])assert.ok(html.includes(shortcut));
 assert.match(html,/class="shortcut-hint" aria-label="Keyboard shortcuts"/);
 assert.match(styles,/\.shortcut-hint/);assert.match(styles,/\.shortcut-hint kbd/);
});

test("Presentation Studio inspector follows content, layers, editing options, then themes",()=>{
 const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 const inspector=html.slice(html.indexOf('<aside class="inspector">'),html.indexOf('</aside></div></section>',html.indexOf('<aside class="inspector">')));
 const positions=["class=\"slide-content-panel\"","id=\"layersPanel\"","class=\"inspector-options\"","class=\"visual-controls\"","class=\"theme-gallery\""].map(token=>inspector.indexOf(token));
 assert.ok(positions.every(position=>position>=0));
 assert.deepEqual(positions,[...positions].sort((a,b)=>a-b));
 assert.match(inspector,/SLIDE CONTENT[\s\S]*id="slideTitle"[\s\S]*id="slideBody"/);
 assert.match(inspector,/id="layersPanel"[\s\S]*class="inspector-options"/);
 assert.match(inspector,/class="visual-controls"[\s\S]*PRESENTATION THEMES/);
 assert.match(inspector,/id="elementEditor"/);
});


test("keeps selected element properties at the top of a persistent inspector",()=>{
 const app=readFileSync(new URL("../presentation-studio/app.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 assert.ok(app.includes('inspector.classList.toggle("has-selected-element",!!item)'));
 assert.ok(app.includes("slideProps.hidden=false"));
 assert.ok(app.includes("layers.hidden=false"));
 assert.ok(app.includes("panel.hidden=!item"));
 assert.ok(html.indexOf('id="elementEditor"')<html.indexOf('id="slideProperties"'));
 assert.ok(styles.includes(".inspector.has-selected-element{max-height:none;overflow:visible"));
 assert.ok(styles.includes(".inspector.has-selected-element .element-editor{width:100%;min-width:0;grid-column:1/-1"));
});


test("keeps presentation bar charts fully opaque with high-contrast bars and labels",()=>{
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 assert.match(styles,/\.studio-element-chart \.canvas-bars\{background:#211832!important/);
 assert.match(styles,/\.studio-element-chart \.canvas-bar\{background:linear-gradient\(180deg,#f19bff 0%,#bd83ff 48%,#9361ff 100%\)/);
 assert.match(styles,/\.studio-element-chart \.canvas-bar-group small\{color:#fff;font-weight:750/);
});


test("fills the complete bar chart element with an opaque plot surface",()=>{
 const styles=readFileSync(new URL("../presentation-studio/styles.css",import.meta.url),"utf8");
 assert.match(styles,/\.studio-element\.studio-element-chart\{background:#211832!important;opacity:1!important/);
 assert.match(styles,/\.studio-element\.studio-element-chart \.canvas-bars\{display:flex;width:100%;height:100%;min-width:0;min-height:0;box-sizing:border-box/);
 assert.match(styles,/\.studio-element\.studio-element-chart \.canvas-bar-group\{opacity:1!important\}/);
});


test("production Presentation Studio opens the established creator screen and keeps the rebuild isolated",()=>{
 const html=readFileSync(new URL("../presentation-studio/index.html",import.meta.url),"utf8");
 const legacy=readFileSync(new URL("../presentation-studio/legacy-editor.html",import.meta.url),"utf8");
 assert.match(html,/id="stateScreen"/);
 assert.match(html,/id="workspace" hidden/);
 assert.match(html,/id="generateOutline"/);
 assert.match(html,/id="sourceFile"/);
 assert.match(html,/id="savedList"/);
 assert.match(html,/src="\.\/app\.js/);
 assert.match(legacy,/id="verificationTitle"/);
 const rebuild=readFileSync(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
 assert.match(rebuild,/id="studioApp" hidden/);
});

test("rebuilt Presentation Studio opens a Google Slides-inspired welcome screen without auto-opening saved work",()=>{
 const html=readFileSync(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
 const app=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const styles=readFileSync(new URL("../presentation-studio/rebuild/editor.css",import.meta.url),"utf8");
 for(const id of ["welcomeScreen","welcomeNew","welcomePrompt","welcomeGenerate","welcomeImportPptx","welcomeImportPdf","startProjectList","editorShell"])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(app,/function showWelcome\(\)/);assert.match(app,/function createBlankPresentation\(\)/);assert.match(app,/async function createAIPresentation\(\)/);assert.match(app,/async function refreshProjectList\(\)/);
 assert.doesNotMatch(app,/if\(projects\.length\)\{state\.doc=await loadAccountProject/);assert.match(app,/showWelcome\(\)/);
 assert.match(styles,/\.workspace\{display:grid;grid-template-columns:218px minmax\(0,1fr\) 296px/);assert.match(styles,/\.canvas-stage\{min-height:0;flex:1/);assert.match(styles,/\.inspector\{min-height:0;overflow-y:auto/);
});

test("Presentation Studio exposes the full supported shape menu and resizes from every handle",()=>{
 const html=readFileSync(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
 const app=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const shapes=readFileSync(new URL("../presentation-studio/elements/shapes.js",import.meta.url),"utf8");
 assert.match(html,/id="shapeMenu"/);
 for(const shape of ["rectangle","rounded-rectangle","ellipse","triangle","diamond","chevron","callout","line","arrow"])assert.ok(html.includes('data-shape-type="'+shape+'"'));
 assert.match(app,/function addElement\(type,shapeType="rounded-rectangle"\)/);
 assert.match(app,/Boolean\(e\.target\.dataset\.resize\)&&targets\.length===1/);
 assert.match(app,/addElement\("shape",button\.dataset\.shapeType\)/);
 assert.match(shapes,/SHAPE_TYPES=Object\.freeze/);
});

test("rebuilt Presentation Studio editor module parses as valid JavaScript",()=>{
 const editorPath=new URL("../presentation-studio/rebuild/editor.js",import.meta.url);
 const result=spawnSync(process.execPath,["--check",editorPath.pathname],{encoding:"utf8"});
 assert.equal(result.status,0,result.stderr||result.stdout||"Rebuilt Presentation Studio editor.js failed syntax validation.");
});

test("rebuilt Presentation Studio keeps object selection alive and opens the contextual inspector",()=>{
 const app=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const html=readFileSync(new URL("../presentation-studio/rebuild/index.html",import.meta.url),"utf8");
 const start=app.slice(app.indexOf("function startPointer"),app.indexOf("function movePointer"));
 const canvas=app.slice(app.indexOf("function renderCanvas"),app.indexOf("function renderInspector"));
 assert.match(app,/function syncCanvasSelection\(\)/);
 assert.match(start,/renderInspector\(\)/);
 assert.match(start,/syncCanvasSelection\(\)/);
 assert.doesNotMatch(start,/render\(\)/);
 assert.match(canvas,/node\.addEventListener\("pointerdown",startPointer\)/);
 assert.doesNotMatch(canvas,/node\.addEventListener\("click"/);
 assert.match(html,/aria-label="Back to slide properties"/);
});
test("chart and table selected-object inspectors expose typography controls",()=>{
 const app=readFileSync(new URL("../presentation-studio/rebuild/editor.js",import.meta.url),"utf8");
 const renderer=readFileSync(new URL("../presentation-studio/rebuild/renderers.js",import.meta.url),"utf8");
 for(const id of ["chartFontFamily","chartTitleFontSize","chartTitleColor","chartLabelFontSize","chartLabelColor","chartValueFontSize","chartValueColor","tableFontFamily","tableFontSize","tableHeaderFontSize","tableTextAlign","tableCellPadding"])assert.ok(app.includes('id="'+id+'"'),"Missing inspector control "+id);
 for(const field of ["titleFontSize","titleColor","labelFontSize","labelColor","valueFontSize","valueColor","headerFontSize","cellPadding"])assert.ok(renderer.includes("style."+field),"Renderer does not apply "+field);
 assert.match(renderer,/Object\.assign\(table\.style,\{fontFamily:style\.fontFamily/);
});
