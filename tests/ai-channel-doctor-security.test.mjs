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

test("integration documentation specifies server-side security and the current provider policy", () => {
  assert.match(readme, /enforces active-account and Advanced Access rules server-side/i);
  assert.match(readme, /2 checkups per account per rolling 24 hours and 10 per IP per rolling 24 hours/i);
  assert.match(readme, /arbitrary client URLs are not fetched/i);
  assert.match(readme, /configured Google Gemini 3\.5 Flash-Lite model only/i);
  assert.match(readme, /does not use OpenRouter or switch to a secondary Gemini model/i);
});