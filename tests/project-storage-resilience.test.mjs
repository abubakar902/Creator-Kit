import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Video Studio treats IndexedDB project writes as canonical when the localStorage index fails", async () => {
  const editor = await read("video-studio/editor.js");
  const save = editor.slice(editor.indexOf("function saveProject()"), editor.indexOf("function assetUrl("));
  assert.match(save, /await dbRequest\("projects","readwrite",s=>s\.put\(snapshot\)\)/);
  assert.ok(save.indexOf("savedRevision=revision") > save.indexOf("await dbRequest"));
  assert.match(save, /indexWarning=true/);
  assert.match(save, /Saved on this device · project list needs repair/);
});

test("Creator Intelligence immediately saves a newly created workspace", async () => {
  const html = await read("creator-intelligence/index.html");
  assert.match(html, /function start\(mode\)\{active=make\(mode\);active\.ownerUid=ownerUid;saved\.unshift\(active\);step=0;drawWorkspace\(\);save\(\)\}/);
});

test("Cloud project backup explicitly warns that original media remains device-local", async () => {
  const sync = await read("shared/cloud-project-sync.js");
  assert.match(sync, /Original media files are not included/);
  assert.match(sync, /Local media was not uploaded/);
  assert.match(sync, /Original media remains local/);
});

test("AI Shorts Maker saves projects with account ownership and filters reads by the signed-in UID", async () => {
  const app = await read("shorts-maker/app.js");
  assert.match(app, /async function dbPut\(value\)[\s\S]*?const uid=auth\?\.currentUser\?\.uid/);
  assert.match(app, /store\.put\(\{\.\.\.value,ownerUid:uid\}\)/);
  assert.match(app, /resolve\(req\.result\.filter\(p=>p&&p\.ownerUid===uid\)/);
  assert.match(app, /item&&item\.ownerUid===uid\?item:null/);
  assert.match(app, /p\.ownerUid!==auth\.currentUser\.uid/);
});

test("AI Shorts Maker cloud restores are assigned to the signed-in account before saving", async () => {\n  const app = await read("shorts-maker/app.js");\n  const restore = app.slice(app.indexOf("async function restoreCloudProject"), app.indexOf("let shortsAccessChecking"));\n  assert.match(restore, /restored\\.ownerUid=auth\\.currentUser\\.uid/);\n  assert.ok(restore.indexOf("restored.ownerUid=auth.currentUser.uid") < restore.indexOf("await dbAdd(restored)"));\n});\n\ntest("AI Shorts Maker provides an explicit, non-destructive legacy project recovery path", async () => {
  const app = await read("shorts-maker/app.js");
  const html = await read("shorts-maker/index.html");
  assert.match(html, /id="recoverLegacyProjects"/);
  assert.match(app, /Only continue if these projects are yours/);
  assert.match(app, /Projects already linked to another account will not be changed/);
});

test("Video Studio scopes new, listed, opened and restored projects to the signed-in account", async () => {
  const app = await read("video-studio/app.js");
  const editor = await read("video-studio/editor.js");
  assert.match(app, /ownerUid:auth\.currentUser\.uid/);
  assert.match(app, /\(Array\.isArray\(rebuiltIndex\)\?rebuiltIndex:readProjects\(\)\)\.filter\(p=>uid&&p&&p\.ownerUid===uid\)/);
  assert.match(app, /p\.ownerUid===auth\?\.currentUser\?\.uid/);
  assert.match(editor, /p=>p\.id===projectId&&p\.ownerUid===auth\?\.currentUser\?\.uid/);
  assert.match(editor, /project&&project\.ownerUid!==auth\.currentUser\.uid/);
  assert.match(editor, /ownerUid:auth\.currentUser\.uid/);
});

test("Video Studio offers an explicit legacy recovery path without changing other accounts' records", async () => {
  const app = await read("video-studio/app.js");
  const html = await read("video-studio/index.html");
  assert.match(html, /id="recoverLegacyVideoProjects"/);
  assert.match(app, /Only continue if these projects are yours/);
  assert.match(app, /record\.ownerUid!==uid/);
});

test("Creator Intelligence workspaces are stored per account and never auto-claim unowned legacy records", async () => {
  const html = await read("creator-intelligence/index.html");
  assert.match(html, /function workspaceKey\(\)\{return KEY\+"\."\+ownerUid;\}/);
  assert.match(html, /saved\.filter\(item=>item&&item\.ownerUid===ownerUid\)/);
  assert.match(html, /item\.ownerUid!==ownerUid/);
  assert.match(html, /localStorage\.setItem\(workspaceKey\(\)/);
  assert.match(html, /id="recoverLegacyWorkspaces"/);
  assert.match(html, /Older source data will be kept unchanged/);
  assert.match(html, /localStorage\.getItem\(workspaceKey\(\)\)/);
});

test("Creator Intelligence uses IndexedDB recovery records when localStorage is unavailable or corrupt", async () => {
  const html = await read("creator-intelligence/index.html");
  assert.match(html, /indexedDB\.open\("trivexaai-creator-intelligence-assets",2\)/);
  assert.match(html, /createObjectStore\("workspaces",\{keyPath:"id"\}\)/);
  assert.match(html, /persistWorkspaceRecord\(active\)/);
  assert.match(html, /readWorkspaceRecords\(\)/);
  assert.match(html, /recovered=await readWorkspaceRecords\(\)/);
  assert.match(html, /Browser storage is full/);
  assert.match(html, /Saved in device recovery storage/);
});

test("Video Studio repairs a missing or corrupt localStorage index from canonical IndexedDB project records", async () => {
  const app = await read("video-studio/app.js");
  assert.match(app, /async function repairProjectIndex\(\)/);
  assert.match(app, /objectStore\("projects"\)\.getAll\(\)/);
  assert.match(app, /localStorage\.setItem\(storageKey,JSON\.stringify\(rebuilt\)\)/);
  assert.match(app, /await repairProjectIndex\(\)/);
});

test("Creator Intelligence inline module parses as valid JavaScript", async () => {
  const html = await read("creator-intelligence/index.html");
  const opening = '<script type="module">';
  const start = html.lastIndexOf(opening);
  assert.notEqual(start, -1, "module script must exist");
  const contentStart = start + opening.length;
  const end = html.indexOf("</script>", contentStart);
  assert.notEqual(end, -1, "module script must close");
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: html.slice(contentStart, end),
    encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test("Video Studio recovery drafts are written to IndexedDB as well as the localStorage fallback", async () => {
  const editor = await read("video-studio/editor.js");
  const app = await read("video-studio/app.js");
  assert.match(editor, /dbVersion=2/);
  assert.match(editor, /createObjectStore\("recovery",\{keyPath:"id"\}\)/);
  assert.match(editor, /dbRequest\("recovery","readwrite",store=>store\.put\(draft\)\)/);
  assert.match(editor, /dbRequest\("recovery","readonly",store=>store\.get\(projectId\)\)/);
  assert.match(editor, /const recoveryDraft=await readRecoveryDraft\(\)/);
  assert.match(app, /indexedDB\.open\("trivexaai-video-studio",2\)/);
  assert.match(app, /transaction\.objectStore\("recovery"\)\.delete\(projectId\)/);
});

test("Video Studio can display IndexedDB-rebuilt projects even when localStorage cannot be rewritten", async () => {
  const app = await read("video-studio/app.js");
  assert.match(app, /try\{localStorage\.setItem\(storageKey,JSON\.stringify\(rebuilt\)\);\}catch\(error\)\{\}/);
  assert.match(app, /return rebuilt/);
  assert.match(app, /function renderProjects\(rebuiltIndex\)/);
  assert.match(app, /renderProjects\(repairedIndex\)/);
});

test("Video Studio deletes canonical IndexedDB data before best-effort index updates", async () => {
  const app = await read("video-studio/app.js");
  const deletion = app.slice(app.indexOf("async function confirmProjectDeletion"), app.indexOf("function openProjectEditor"));
  assert.ok(deletion.indexOf("await deleteProjectData(projectId)") < deletion.indexOf("localStorage.setItem(storageKey"));
  assert.match(deletion, /catch\(error\)\{\}\s*pendingDeleteProjectId=null/);
});

test("Photo Editor flushes its pending local autosave when the page is hidden or closed", async () => {
  const app = await read("photo-editor/app.js");
  assert.match(app, /visibilitychange[\s\S]*?saveProjectImmediately\(\)/);
  assert.match(app, /pagehide[\s\S]*?saveProjectImmediately\(\)/);
  assert.match(app, /await putProject\(state\)/);
});

test("Creator Intelligence flushes recovery saves when the page is hidden or closed", async () => {
  const html = await read("creator-intelligence/index.html");
  assert.match(html, /visibilitychange[\s\S]*?void save\(\)/);
  assert.match(html, /pagehide[\s\S]*?void save\(\)/);
});

test("AI Shorts Maker verifies account ownership before deleting a project", async () => {
  const app = await read("shorts-maker/app.js");
  const deletion = app.slice(app.indexOf("async function dbDelete("), app.indexOf("function fmt("));
  assert.match(deletion, /check\.result\.ownerUid!==uid/);
  assert.match(deletion, /ownership could not be verified/);
});
