import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const connectionPage = await readFile(new URL("../auth/connection-test.html", import.meta.url), "utf8");
const doctorApp = await readFile(new URL("../channel-doctor/app.js", import.meta.url), "utf8");
const doctorHtml = await readFile(new URL("../channel-doctor/index.html", import.meta.url), "utf8");
const worker = await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js", import.meta.url), "utf8");

test("regular users receive a friendly connection result, not the technical report", () => {
  assert.match(connectionPage, /id="friendlySummary"/);
  assert.ok(connectionPage.includes('$("technicalReport").hidden=!isAdmin;'));
  assert.match(connectionPage, /const isAdmin=data\.user\.role==="admin"/);
  assert.ok(connectionPage.includes('$("technicalReport").hidden=!isAdmin;'));
  assert.ok(connectionPage.includes('$("friendlySummary").hidden=isAdmin;'));
  assert.match(connectionPage, /Everything is connected/);
});

test("the full technical connection report is revealed only after Worker confirms admin role", () => {
  assert.match(connectionPage, /data\.user\.role==="admin"/);
  assert.match(connectionPage, /Admin list test skipped because this account is not an admin/);
});

test("Owner Diagnostics stays hidden by default and needs an explicit Worker owner grant", () => {
  assert.match(doctorHtml, /id="providerDiagnostics"[^>]*hidden/);
  assert.match(doctorApp, /access\?\.allowed===true&&access\?\.access==="approved"&&access\?\.providerDiagnosticsAvailable===true/);
  assert.match(worker, /const isOwner = diagnosticOwner\?\.status === "active" && diagnosticOwner\?\.role === "admin"/);
  assert.match(worker, /if \(!isOwner\) return reply\(\{error:"Owner permission required\.",code:"OWNER_REQUIRED"\},403\)/);
});
