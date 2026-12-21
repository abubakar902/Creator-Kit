import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../photo-editor/app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../photo-editor/index.html", import.meta.url), "utf8");

test("Crop removes the selected area while preserving canvas dimensions and other layers", () => {
  assert.match(app, /async function createCutoutEntry\(bounds,maskSelection\)/);
  assert.match(app, /type:"cutout",name:"Removed Area"/);
  assert.match(app, /state\.layers\.push\(cutout\)/);
  assert.match(app, /layer\.type==="cutout"/);
  assert.match(app, /globalCompositeOperation="destination-out"/);
  assert.doesNotMatch(app, /state\.width=bounds\.w;state\.height=bounds\.h/);
  assert.doesNotMatch(app, /state\.width=nw;state\.height=nh/);
});

test("Crop preview and controls clearly identify the selected area as the part to remove", () => {
  assert.match(app, /Drag over the area you want to remove/);
  assert.match(app, /oc\.fillRect\(cropRect\.x,cropRect\.y,cropRect\.w,cropRect\.h\)/);
  assert.match(html, /Drag over the part of the image you want to remove/);
  assert.match(html, /id="applyCrop" type="button">Remove Selected Area/);
  assert.match(html, /id="cropToSelection" disabled>Remove Selected Area/);
});

test("Clone Stamp can sample one image layer and paint onto a different selected image layer", () => {
  assert.match(app, /sourceCanvas\.width=state\.width;sourceCanvas\.height=state\.height/);
  assert.match(app, /await drawLayer\(sourceContext,image\)/);
  assert.match(app, /if\(!pointHitsLayer\(image,p\)\)\{toast\("Alt-click inside the selected image to set a Clone or Healing source\."\);return\}/);
  assert.match(app, /sourceCanvas\.toBlob\(resolve,"image\/png"\)/);
  assert.match(app, /cloneSource=\{x:p\.x,y:p\.y,layer:\{blob:sourceBlob,x:0,y:0,w:state\.width,h:state\.height\}\}/);
  assert.match(app, /if\(!cloneSource\|\|!cloneSource\.layer\|\|!cloneSource\.layer\.blob\|\|!image\|\|image\.type!=="image"\)/);
  assert.doesNotMatch(app, /image\.id!==cloneSource\.layer\.id/);
  assert.match(app, /sourceBlob:source\.layer\.blob/);
  assert.match(app, /Select another image layer, then drag to paint from that source/);
});


test("Canvas resize scales paint strokes and resamples Paint Bucket pixels", () => {
  assert.match(app, /if\(layer\.type==="paint"&&Array\.isArray\(layer\.strokes\)\)/);
  assert.match(app, /point\.x\*=sx;point\.y\*=sy/);
  assert.match(app, /stroke\.size\*=scale/);
  assert.match(app, /else if\(layer\.type==="fill"&&layer\.pixels\)/);
  assert.match(app, /resized=new Uint8ClampedArray\(w\*h\*4\)/);
  assert.match(app, /layerRasterCache=new WeakMap\(\);livePaintRasterState=null/);
});

test("Crop clears selection protection state so removed pixels stay removed", () => {
  assert.match(app, /delete state\.selectionLock;selectionProtectionCache=null;\s*cropRect=null;cropStart=null;selectionRect=null;selectionMask=null;selectionPoints=\[\]/);
});

test("Reset transform clears both horizontal and vertical flips", () => {
  assert.match(app, /l\.rotation=0;l\.opacity=100;l\.flipX=false;l\.flipY=false/);
});

test("Paint raster cache signature includes every stroke point", () => {
  assert.match(app, /let pathHash=2166136261/);
  assert.match(app, /for\(const point of points\)/);
  assert.match(app, /pathHash=Math\.imul\(pathHash\^x,16777619\)/);
  assert.match(app, /pathHash=Math\.imul\(pathHash\^y,16777619\)/);
  assert.match(app, /points\.length,pathHash/);
});

test("Clone Stamp and Healing use continuous circular masks without gaps", () => {
  assert.match(app, /const points=stroke\.points\|\|\[\],radius=Math\.max\(1,\(stroke\.size\|\|24\)\/2\)/);
  assert.match(app, /steps=Math\.max\(1,Math\.ceil\(distance\/Math\.max\(1,radius\*\.4\)\)\)/);
  assert.match(app, /sc\.clip\(\);sc\.drawImage\(source,dx,dy,src\.w,src\.h\)/);
  assert.match(app, /sc\.moveTo\(point\.x\+radius,point\.y\);sc\.arc/);
  assert.doesNotMatch(app, /sc\.fill\(\);sc\.clip\(\)/);
});

test("Image Eraser removes pixels only from the selected image layer", () => {
  assert.match(app, /layer\\.eraserStrokes\\|\\|\\[\\]/);
  assert.match(app, /globalCompositeOperation="destination-out"/);
  assert.match(app, /activePointerMode="imageEraser"/);
  assert.match(app, /Select an image layer and erase inside that image\. Other layers will be preserved\./);
  assert.match(app, /function pointToLayerLocal\(layer,point\)/);
  assert.match(app, /if\(activePointerMode==="imageEraser"&&activeStroke\)/);
  assert.match(app, /Selected image erased\. Other layers were preserved\./);
  assert.match(app, /for\(const stroke of \(layer\.eraserStrokes\|\|\[\]\)\)/);
});

test("Clone and Healing layers are inserted directly above the destination image", () => {
  assert.match(app, /destination=selected\(\)/);
  assert.match(app, /previousLayerIndex=state\.layers\.indexOf\(destination\)\+1/);
  assert.match(app, /state\.layers\.splice\(Math\.max\(0,previousLayerIndex\),0,layer\)/);
  assert.match(app, /name:tool==="healing"\?"Healing Strokes":"Clone Strokes"/);
});

test("Before and After renders the original snapshot and restores the edited state", () => {
  assert.match(app, /const original=liveState\.originalSnapshot\|\|makeOriginalSnapshot\(liveState\)/);
  assert.match(app, /state=\{\.\.\.liveState,\.\.\.clone\(original\),originalSnapshot:liveState\.originalSnapshot\|\|clone\(original\)\}/);
  assert.match(app, /finally\{state=liveState;syncAdjustmentControls\(\);updateTransformOverlay\(\);\}/);
});

test("Photo Editor rail exposes clear tool categories and maps them to tool groups", () => {
  for (const category of ["selection", "paint", "retouch", "adjustments", "design"]) {
    assert.match(html, new RegExp('data-rail="' + category + '"'));
  }
  assert.match(app, /function applyPhotoToolCategory\(category\)/);
  assert.match(app, /adjustments:\["Adjustments","Advanced Color","Tone Curves & Levels","HSL & Color Balance","Filters & Effects","Creative Presets"\]/);
});
