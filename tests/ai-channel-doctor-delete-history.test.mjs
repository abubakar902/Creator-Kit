import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../channel-doctor/styles.css",import.meta.url),"utf8");

test("channel deletion is owner-scoped and removes all channel-linked medical records atomically",()=>{
 assert.match(worker,/channel_doctor_channel_delete/);
 assert.match(worker,/SELECT id FROM channel_doctor_channels WHERE id=\? AND uid=\?/);
 assert.match(worker,/env\.TRIVEXA_DB\.batch\(\[/);
 for(const table of ["channel_doctor_treatments","channel_doctor_followups","channel_doctor_conversations","channel_doctor_checkups","channel_doctor_cases","channel_doctor_due_date_repairs","channel_doctor_checkup_claims","channel_doctor_channels"]){
  assert.match(worker,new RegExp("DELETE FROM "+table+" WHERE"));
 }
 assert.match(worker,/deletedChannelId:id/);
});

test("saved channel cards expose a separately confirmed Delete action without replacing Archive",()=>{
 assert.match(app,/remove\.textContent="Delete"/);
 assert.match(app,/deleteChannel\(ch,remove\)/);
 assert.match(app,/Permanently delete/);
 assert.match(app,/report\.channelId!==ch\.id/);
 assert.match(app,/channel_doctor_channel_archive/);
});

test("duplicate registration summary is removed while the primary Add New Channel action remains",()=>{
 assert.match(html,/id="showRegister"/);
 assert.match(html,/id="channelRegisterForm"/);
 assert.doesNotMatch(html,/Register a channel<\/summary>/);
});

test("medical history defaults to the latest checkup date and expands older dates on demand",()=>{
 assert.match(app,/latestCheckupEvent/);
 assert.match(app,/latest-date-group/);
 assert.match(app,/history-older-dates/);
 assert.match(app,/Show More · /);
 assert.match(app,/Show Less/);
 assert.match(app,/olderWrap\.hidden=true/);
 assert.match(app,/history-date-group/);
 assert.match(css,/\.history-date-card/);
});

test("high-score auto-close and user reopen behavior remain unchanged",()=>{
 assert.match(worker,/overallScore >= 90 && scoreCoverage >= 80/);
 assert.match(worker,/channel_doctor_case_reopen/);
 assert.match(app,/Reopen a case and start a new checkup/);
});

test("channel cards and medical history keep full-width readable layout on narrow screens",()=>{
 assert.match(css,/\.saved-channel-card\{[\s\S]*?display:flex!important;flex-direction:column!important/);
 assert.match(css,/\.saved-channel-card h3\{[\s\S]*?writing-mode:horizontal-tb/);
 assert.match(css,/\.medical-history-content\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)!important/);
 assert.match(css,/@media\(max-width:600px\)/);
 assert.match(css,/\.history-record-rich\{grid-template-columns:minmax\(0,1fr\)/);
});
