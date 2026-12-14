import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
test("AI report schema includes evidence-based prescriptions instead of weekly/monthly plans",()=>{
 assert.match(worker,/treatments \(array of up to 8 objects/);
 assert.match(worker,/followupDays 7-60/);
 assert.match(worker,/Do not include generic 7-day or 30-day plans/);
 assert.match(worker,/INSERT INTO channel_doctor_treatments/);
});
test("treatment status updates are validated and owner-scoped",()=>{
 assert.match(worker,/channel_doctor_treatment_update/);
 assert.match(worker,/needs_improvement/);
 assert.match(worker,/WHERE id=\? AND uid=\?/);
});
test("frontend shows prescribed treatment and progress status controls",()=>{
 assert.match(app,/Doctor-prescribed treatments/);
 assert.match(app,/Needs More Improvement/);
 assert.match(app,/channel_doctor_treatment_update/);
});
