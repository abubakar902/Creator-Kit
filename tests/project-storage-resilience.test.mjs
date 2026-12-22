import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Video Studio treats IndexedDB project writes as canonical when the localStorage index fails", async () => {
  const editor = await read("video-studio/editor.js");
  const save = editor.slice(editor.indexOf("function saveProject()"), editor.indexOf("function assetUrl("));
  assert.match(save, /await dbRequest\("projects","readwrite",s=>s\.put\(snapshot\)\)/);
  assert.ok(save.indexOf("savedRevision=revision") > save.indexOf("await dbRequest"));
  assert.match(save, /indexWarning=true/);
  assert.match(save, /Saved on this device · project list needs repair/);
  assert.doesNotMatch(save, /localStorage\.setItem\(projectKey[\s\S]*?throw error/);
});

test("Creator Intelligence immediately saves a newly created workspace", async () => {
  const html = await read("creator-intelligence/index.html");
  assert.match(html, /function start\(mode\)\{active=make\(mode\);saved\.unshift\(active\);step=0;drawWorkspace\(\);save\(\)\}/);
});

test("Cloud project backup explicitly warns that original media remains device-local", async () => {
  const sync = await read("shared/cloud-project-sync.js");
  assert.match(sync, /Original media files are not included/);
  assert.match(sync, /Local media was not uploaded/);
  assert.match(sync, /Original media remains local/);
});
