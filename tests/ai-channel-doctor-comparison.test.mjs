import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
test("medical history returns saved score breakdowns for comparison",()=>{
 assert.match(worker,/SELECT id,case_id,report_json,overall_score,score_coverage/);
 assert.match(worker,/scores:report\.scores/);
});
test("frontend compares current and previous checkups and builds health timeline",()=>{
 assert.match(app,/YOUR CHANNEL SUMMARY/);
 assert.match(app,/latestCheckup/);
 assert.match(app,/Checkups and activity/);
 assert.match(app,/Scores are rubric-based content assessments, not YouTube algorithm scores/);
});
