import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../channel-doctor/styles.css",import.meta.url),"utf8");

test("medical records schema covers every approved workflow object",()=>{
 for(const table of ["channel_doctor_channels","channel_doctor_cases","channel_doctor_checkups","channel_doctor_treatments","channel_doctor_conversations","channel_doctor_followups"])assert.ok(worker.includes("CREATE TABLE IF NOT EXISTS "+table));
});

test("all personal record actions use verified account ownership",()=>{
 for(const action of ["channel_doctor_channel_list","channel_doctor_channel_create","channel_doctor_channel_update","channel_doctor_channel_archive","channel_doctor_medical_history","channel_doctor_conversation","channel_doctor_treatment_update","channel_doctor_case_reopen"])assert.ok(worker.includes(action));
 assert.match(worker,/WHERE id=\? AND uid=\?/);
 assert.match(worker,/WHERE uid=\? AND channel_id=\?/);
});

test("audit flow remains Gemini-only and saves server-computed health records",()=>{
 const audit=worker.slice(worker.indexOf('if (body.action === "channel_doctor_audit")'),worker.indexOf("CREATOR INTELLIGENCE —"));
 assert.match(audit,/gemini-3\.5-flash-lite/);
 assert.match(audit,/gemini-3\.1-flash-lite/);
 assert.doesNotMatch(audit,/OPENROUTER/);
 assert.match(audit,/scoreCoverage >= 80/);
 assert.match(audit,/INSERT INTO channel_doctor_checkups/);
 assert.match(audit,/INSERT INTO channel_doctor_treatments/);
 assert.match(audit,/INSERT INTO channel_doctor_followups/);
});

test("frontend provides cloud channel registration, treatment tracking and PDF exports",()=>{
 for(const id of ["channelRegisterForm","channelList","registeredChannelSelect","medicalHistoryPanel","doctorConversationForm","exportPdf","exportMedicalPdf"])assert.ok(html.includes('id="'+id+'"'));
 assert.match(app,/Previous vs Current Checkup/);
 assert.match(app,/Health Timeline/);
 assert.match(app,/channel_doctor_case_reopen/);
 assert.match(css,/@media print/);
});
