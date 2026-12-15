import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const html = await readFile(new URL("../channel-doctor/index.html", import.meta.url), "utf8");
const app = await readFile(new URL("../channel-doctor/app.js", import.meta.url), "utf8");

test("workspace exposes expected audit and report controls", () => {
  for (const id of ["registerName","registerNiche","registerRecentVideos","registerCompetitors","registerTotalVideos","consent","runAudit","report","savedReports","copyReport","downloadReport","deleteReport","clearReports"]) {
    assert.ok(html.includes('id="' + id + '"'), "missing #" + id);
  }
});
test("user consent is required before starting an audit", () => {
  assert.match(html, /id="consent"[^>]*required/);
  assert.match(app, /if\s*\(!\$\("consent"\)\.checked\)/);
});
test("report persistence is browser-local and bounded", () => {
  assert.match(app, /localStorage\.getItem\(key\(\)\)/);
  assert.match(app, /localStorage\.setItem\(key\(\)/);
  assert.match(app, /x\.slice\(0,25\)/);
  assert.match(app, /trivexaai-channel-doctor-v1/);
});
test("copy, export, and delete actions are wired", () => {
  assert.match(app, /navigator\.clipboard\.writeText\(reportText\(active\)\)/);
  assert.match(app, /new Blob\(\[reportText\(active\)\]/);
  assert.match(app, /save\(load\(\)\.filter\(x=>x\.id!==active\.id\)\)/);
});
test("audit requests have a hard client timeout and restore submit state", () => {
  assert.match(app, /new AbortController\(\)/);
  assert.match(app, /setTimeout\(\(\)=>controller\.abort\(\),55000\)/);
  assert.match(app, /signal:controller\.signal/);
  assert.match(app, /finally\{busy=false;\$\("progress"\)\.hidden=true;await refreshCheckupEligibility\(savedChannelId\)/);
});
test("saved report context title and competitor counts are bounded", () => {
  assert.match(app, /recentVideos.length>15/);
  assert.match(app, /competitors.length>3/);
});

test("report labels avoid claiming algorithmic outcomes", () => {
  assert.match(app, /not YouTube algorithm scores/i);
  assert.match(app, /No views, CTR, subscribers, rankings or growth are guaranteed/i);
});
test("audit UI describes Gemini primary and Gemini-only backup", () => {
  assert.match(app, /Gemini 3\.5 Flash-Lite primary/i);
  assert.match(app, /Gemini 3.1 Flash-Lite backup/i);
  assert.doesNotMatch(app, /OpenRouter backup/i);
});
