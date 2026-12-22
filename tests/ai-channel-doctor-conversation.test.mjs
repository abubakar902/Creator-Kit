import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");
test("Doctor conversation uses one configured Gemini model only",()=>{
 assert.match(worker,/channel_doctor_conversation/);
 assert.match(worker,/gemini-3\.5-flash-lite/);
 assert.doesNotMatch(worker.slice(worker.indexOf('if (a === "channel_doctor_conversation")'),worker.indexOf('if (a === "channel_doctor_medical_history")')),/gemini-3\.1-flash-lite/);
 assert.doesNotMatch(worker.slice(worker.indexOf('if (a === "channel_doctor_conversation")'),worker.indexOf('if (a === "channel_doctor_medical_history")')),/OPENROUTER/);
});
test("Doctor conversation persists both user and assistant messages by owner and channel",()=>{
 assert.match(worker,/INSERT INTO channel_doctor_conversations/);
 assert.match(worker,/WHERE id=\? AND uid=\?/);
 assert.match(worker,/conversationSaved:true/);
});
test("conversation form is connected to the authenticated Worker request",()=>{
 assert.match(html,/id="doctorConversationForm"/);
 assert.match(app,/channel_doctor_conversation/);
 assert.match(app,/activeChannelId/);
});
