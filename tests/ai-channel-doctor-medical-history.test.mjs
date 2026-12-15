import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");
test("medical history fetch is scoped by verified UID and channel ID",()=>{
 assert.match(worker,/channel_doctor_medical_history/);
 assert.match(worker,/WHERE id=\? AND uid=\?/);
 assert.match(worker,/WHERE uid=\? AND channel_id=\?/);
 assert.match(worker,/ORDER BY created_at DESC LIMIT 50/);
});
test("medical history UI loads all independent record groups",()=>{
 assert.match(app,/channel_doctor_medical_history/);
 assert.match(app,/Cloud medical history independently loads Cases, Checkups, Treatments, Follow-ups, and Doctor conversation records/);
 for(const name of ["Cases","Checkups","Treatments","Follow-ups","Doctor conversation"])assert.ok(app.includes(name));
 assert.match(html,/id="medicalHistoryPanel"/);
});

test("collapsed activity shows only the latest checkup, its task update and its follow-up review",()=>{
 assert.match(app,/latestCheckupEvent/);
 assert.match(app,/e\.item\.checkup_id===latestCheckup\.id/);
 assert.match(app,/const featuredEvents=\[latestCheckupEvent,latestTreatment,latestFollowup\]/);
 assert.match(app,/LATEST CHECKUP/);
 assert.match(app,/Show More · \+olderDates\.length\+" earlier date\(s\)"/);
 assert.match(app,/history-archive-date/);
 assert.doesNotMatch(app,/Saved activity · Newest first/);
});
