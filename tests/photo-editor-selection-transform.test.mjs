import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../photo-editor/app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../photo-editor/index.html", import.meta.url), "utf8");

test("Photo Editor starts in dedicated Selection mode", () => {
  assert.match(app, /let activeTool="selectLayer"/);
  assert.match(app, /setActiveTool\("selectLayer"\);zoomLevel=100/);
  assert.match(html, /id="moveToolTop"[^>]*>↖ Selection/);
});

test("top Selection control only activates layer move and resize mode", () => {
  assert.match(app, /\$\("moveToolTop"\)\.addEventListener\("click",\(\)=>setActiveTool\("selectLayer"\)\)/);
  assert.match(app, /selectLayer:"moveToolTop"/);
  assert.match(app, /!\["move","selectLayer"\]\.includes\(activeTool\)/);
  assert.match(app, /if\(activeTool!=="selectLayer"\)setActiveTool\("selectLayer"\)/);
});

test("adding an image automatically selects it and switches to Selection mode", () => {
  assert.match(app, /state\.layers\.push\(layer\);selectedId=layer\.id;state\.selectedLayerId=selectedId;setActiveTool\("selectLayer"\);render\(\)\.then\(scheduleSave\)/);
});

test("existing rectangle, lasso, brush and crop tools remain independently wired", () => {
  for (const tool of ["select", "lasso", "brush", "eraser", "crop"]) {
    assert.ok(app.includes(`setActiveTool("${tool}")`), `missing existing tool: ${tool}`);
  }
});


test("Selection and Move hit-testing skips full-canvas paint, fill, and cutout layers", () => {
  assert.match(app, /find\(l=>l\.visible!==false&&!\["paint","fill","cutout"\]\.includes\(l\.type\)&&pointHitsLayer\(l,p\)\)/);
});

test("Opening a project clears all previous selection and live paint state", () => {
  assert.match(app, /function setState\(next\)\{manualPatchSource=null;selectionProtectionCache=null;selectionRect=null;selectionMask=null;selectionPoints=\[\];livePaintRasterState=null;state=next;/);
});

test("Brush and Paint Bucket layers render in their actual layer-stack position", () => {
  assert.match(app, /for\(const layer of state\.layers\)\{\s*if\(layer\.type==="paint"\|\|layer\.type==="fill"\)\{\s*c\.save\(\);c\.filter="none";await drawLayer\(c,layer\);c\.restore\(\);/);
  assert.doesNotMatch(app, /for\(const layer of paintOverlays\)await drawLayer\(c,layer\)/);
});

test("Starting a brush or eraser stroke does not reorder an existing paint layer", () => {
  const beginPaint = app.match(/function beginPaint\(point,tool\)\{([\s\S]*?)\n\}/)?.[1] || "";
  assert.ok(beginPaint, "beginPaint implementation should exist");
  assert.match(beginPaint, /pushPaintStrokeHistory\(layer,!existing,oldIndex,previousSelectedId\)/);
  assert.doesNotMatch(beginPaint, /state\.layers\.push\(state\.layers\.splice\(oldIndex,1\)\[0\]\)/);
});

test("Text fill and outline color changes create Undo history before editing", () => {
  assert.match(app, /let textColorHistoryReady=false;const beginTextColor=\(\)=>\{if\(state&&selectedTargets\(\)\.some\(layer=>layer\.type==="text"\)&&!textColorHistoryReady\)\{pushHistory\(\);textColorHistoryReady=true\}\}/);
  assert.match(app, /let textOutlineColorHistoryReady=false;const beginTextOutlineColor=\(\)=>\{if\(state&&selectedTargets\(\)\.some\(layer=>layer\.type==="text"\)&&!textOutlineColorHistoryReady\)\{pushHistory\(\);textOutlineColorHistoryReady=true\}\}/);
  assert.match(app, /\$\("textColor"\)\.addEventListener\("change",\(\)=>\{textColorHistoryReady=false;/);
  assert.match(app, /\$\("textOutlineColor"\)\.addEventListener\("change",\(\)=>\{textOutlineColorHistoryReady=false;/);
});

test("Clone and Healing create a dedicated layer without moving existing paint layers", () => {
  const cloneHandler = app.match(/if\(activePointerMode==="clonePending"&&cloneGesture\)\{([\s\S]*?)\n \}/)?.[1] || "";
  assert.ok(cloneHandler, "clone pending handler should exist");
  assert.match(cloneHandler, /previousLayerIndex=state\.layers\.indexOf\(destination\)\+1/);
  assert.match(cloneHandler, /state\.layers\.splice\(Math\.max\(0,previousLayerIndex\),0,layer\)/);
  assert.match(cloneHandler, /pushPaintStrokeHistory\(layer,true,previousLayerIndex,previousSelectedId\)/);
  assert.doesNotMatch(cloneHandler, /state\.layers\.push\(state\.layers\.splice/);
});

test("Redo restores paint and clone layers at their previous stack position", () => {
  const redo = app.match(/function redo\(\)\{([\s\S]*?)\n\}/)?.[1] || "";
  assert.ok(redo, "redo implementation should exist");
  assert.match(redo, /const insertAt=Number\.isInteger\(entry\.index\)\?entry\.index:state\.layers\.length;state\.layers\.splice/);
  assert.match(redo, /const index=state\.layers\.indexOf\(layer\),insertAt=Number\.isInteger\(entry\.previousLayerIndex\)\?entry\.previousLayerIndex:index/);
  assert.doesNotMatch(redo, /state\.layers\.push\(layer\)/);
});

test("Interactive editing renders at native canvas resolution", () => {
  assert.match(app, /INTERACTION_PREVIEW_MAX_PIXELS=Number\.POSITIVE_INFINITY/);
  assert.match(app, /const useScaledPreview=false/);
  assert.match(app, /currentRenderScaleX=1;currentRenderScaleY=1/);
});


test("Fit keeps the full Photo Editor canvas inside both stage dimensions", () => {
  assert.match(app, /const fitRatio=Math\.min\(availableW\/Math\.max\(1,state\.width\),availableH\/Math\.max\(1,state\.height\)\)/);
  assert.match(app, /paddingY=.*availableH=Math\.max\(1,stage\.clientHeight-paddingY\)/);
});
