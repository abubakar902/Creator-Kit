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
test("audit progress uses neutral wording without exposing model names", () => {
  assert.match(app, /Analyzing channel health and available evidence/);
  assert.doesNotMatch(app, /Gemini 3\.5 Flash-Lite primary/i);
  assert.doesNotMatch(app, /Gemini 3\.1 Flash-Lite backup/i);
  assert.doesNotMatch(app, /OpenRouter backup/i);
});


test("saved channel launcher uses stable three-column cards without character-by-character wrapping", async () => {
  const css = await readFile(new URL("../channel-doctor/styles.css", import.meta.url), "utf8");
  assert.match(css, /#channelList\.saved-channels\s*\{[^}]*grid-template-columns:\s*repeat\(3,minmax\(0,1fr\)\)!important/s);
  assert.match(css, /#channelList \.saved-channel-card\s*\{[^}]*flex-direction:\s*column/s);
  assert.match(css, /#channelList \.saved-channel-card h3\s*\{[^}]*overflow-wrap:\s*break-word;[^}]*word-break:\s*normal;[^}]*writing-mode:\s*horizontal-tb/s);
  assert.match(css, /@media\(max-width:900px\)\s*\{\s*#channelList\.saved-channels\s*\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important\}\s*\}/s);
  assert.match(css, /@media\(max-width:600px\)\s*\{\s*#channelList\.saved-channels\s*\{grid-template-columns:minmax\(0,1fr\)!important\}/s);
});

test("Medical History presents an understandable three-part summary with responsive cards", async () => {
  const css = await readFile(new URL("../channel-doctor/styles.css", import.meta.url), "utf8");
  assert.match(app, /Understand your channel at a glance/);
  assert.match(app, /Latest channel checkup/);
  assert.match(app, /What needs attention/);
  assert.match(app, /Your next step/);
  assert.match(app, /Latest checkup and its updates/);
  assert.match(app, /Show More · /);
  assert.match(css, /#medicalHistoryPanel \.health-metrics\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /#medicalHistoryPanel \.health-metric\.summary-latest/);
  assert.match(css, /@media\(max-width:600px\)/);
});

test("Medical History has a plain-language three-part summary", async () => {
 const css = await readFile(new URL("../channel-doctor/styles.css", import.meta.url), "utf8");
 assert.match(app, /Understand your channel at a glance/);
 assert.match(app, /Latest channel checkup/);
 assert.match(app, /What needs attention/);
 assert.match(app, /Your next step/);
 assert.match(app, /Main finding:/);
 assert.match(app, /Task: /);
 assert.match(app, /Your question:/);
 assert.match(app, /Show More · /);
 assert.match(css, /#medicalHistoryPanel \.health-metrics\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(css, /#medicalHistoryPanel \.health-metric\.summary-latest/);
 assert.match(css, /@media\(max-width:600px\)[\s\S]*#medicalHistoryPanel \.health-metrics\{grid-template-columns:minmax\(0,1fr\)/);
});
