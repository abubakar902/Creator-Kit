import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");
test("overall health score is computed by the Worker from assessed rubric coverage",()=>{
 assert.match(worker,/const categoryWeights = \{ readiness: 25, title: 25, description: 20, strategy: 30 \}/);
 assert.match(worker,/weightedCoverage >= 50/);
 assert.match(worker,/scoreCoverage/);
 assert.match(worker,/diagnosisSeverity/);
 assert.match(worker,/algorithmScore:false/);
});
test("checkups are linked to an owner-verified saved channel and persisted in D1",()=>{
 assert.match(worker,/SELECT id FROM channel_doctor_channels WHERE id=\? AND uid=\? AND archived_at IS NULL/);
 assert.match(worker,/INSERT INTO channel_doctor_checkups/);
 assert.match(worker,/INSERT INTO channel_doctor_cases/);
 assert.match(app,/channelId:savedChannelId/);
 assert.match(html,/id="registeredChannelSelect"/);
});
test("report UI displays overall score, confidence and diagnosis",()=>{
 assert.match(app,/OVERALL CHANNEL HEALTH/);
 assert.match(app,/r\.diagnosis\?\.confidence/);
});
