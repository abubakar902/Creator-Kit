import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const app = await readFile(new URL("../channel-doctor/app.js", import.meta.url), "utf8");
const readme = await readFile(new URL("../channel-doctor/README.md", import.meta.url), "utf8");
const auth = await readFile(new URL("../auth/auth-client.js", import.meta.url), "utf8");

test("workspace uses shared Firebase auth client", () => {
  assert.match(app, /import\s*\{\s*auth\s*,\s*authReady\s*,\s*workerRequest\s*\}\s*from\s*["']\.\.\/auth\/auth-client\.js["']/);
  assert.match(app, /await\s+authReady/);
  assert.match(auth, /getIdToken\(\)/);
  assert.match(auth, /headers\.set\(["']Authorization["'],\s*["']Bearer "\s*\+\s*token\)/);
});
test("workspace access, provider diagnostics and audit use dedicated Worker actions", () => {
  assert.match(app, /action:\s*["']channel_doctor_workspace_access["']/);
  assert.match(app, /action:\s*["']channel_doctor_audit["']/);
  assert.match(app, /toolId:\s*["']channel-doctor["']/);
  assert.ok(app.includes("channel_doctor_provider_diagnostic"));
  assert.ok(app.includes("providerDiagnosticsAvailable"));
  assert.ok(app.includes("channel_doctor_provider_diagnostic"));
  assert.ok(app.includes("providerDiagnosticsAvailable"));
});
test("client does not directly fetch user-submitted channel URLs", () => {
  assert.doesNotMatch(app, /\bfetch\s*\(\s*(?:input\.channel|channelUrl|competitor)/i);
  assert.match(app, /Only YouTube channel URLs are supported/);
  assert.match(app, /url:"https:\/\/www\.youtube\.com\/channel\/"\+id\[1\]/);
});
test("saved profile details remain text-only and no thumbnail upload route exists", () => {
  assert.match(app, /profileDetails\|\|\{\}/);
  assert.doesNotMatch(app, /FormData\([^)]*thumbnail|fetch\([^)]*thumbnail/i);
  assert.doesNotMatch(app, /createImageBitmap\(file\)/);
});

test("integration documentation specifies server-side security", () => {
  assert.match(readme, /Enforce active account and Advanced Access server-side/i);
  assert.match(readme, /2 audits\/account\/24h and 10\/IP\/24h/i);
  assert.match(readme, /never fetch arbitrary client URLs/i);
  assert.match(readme, /free-only provider path; no paid fallback/i);
});