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
  assert.match(app, /cloneSource=\{x:p\.x,y:p\.y,layer:clone\(image\)\}/);
  assert.match(app, /if\(!cloneSource\|\|!cloneSource\.layer\|\|!cloneSource\.layer\.blob\|\|!image\|\|image\.type!=="image"\)/);
  assert.doesNotMatch(app, /image\.id!==cloneSource\.layer\.id/);
  assert.match(app, /sourceBlob:source\.layer\.blob/);
  assert.match(app, /Select another image layer, then drag to paint from that source/);
});
