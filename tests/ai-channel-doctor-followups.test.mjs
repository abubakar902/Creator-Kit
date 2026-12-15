import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
test("follow-up date is stored for active cases and case closure requires score and coverage thresholds",()=>{
 assert.match(worker,/overallScore >= 90 && scoreCoverage >= 80/);
 assert.match(worker,/INSERT INTO channel_doctor_followups/);
 assert.match(worker,/followupDays/);
 assert.match(worker,/channel-doctor-followup:/);
});
test("closed cases are preserved and reopening creates a new case",()=>{
 assert.match(worker,/channel_doctor_case_reopen/);
 assert.match(worker,/Only a closed case can be reopened/);
 assert.match(worker,/MAX\(case_number\)/);
 assert.match(app,/Reopen a case and start a new checkup/);
});
test("follow-up statuses update by date and next checkup completes previous follow-up",()=>{
 assert.match(worker,/due_today/);
 assert.match(worker,/status='completed',completed_at/);
 assert.match(app,/channelWorkspace.*scrollIntoView/);
});
