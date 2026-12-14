import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");

test("saved channel actions are owner-scoped and use D1 records",()=>{
 assert.match(worker,/channel_doctor_channel_list/);
 assert.match(worker,/channel_doctor_channel_create/);
 assert.match(worker,/channel_doctor_channel_update/);
 assert.match(worker,/channel_doctor_channel_archive/);
 assert.match(worker,/WHERE uid=\? AND archived_at IS NULL/);
 assert.match(worker,/WHERE id=\? AND uid=\?/);
});

test("channel registration validates supported YouTube channel URL forms",()=>{
 assert.match(worker,/Only YouTube channel URLs are supported/);
 assert.match(worker,/Use a \/channel\/UC… or \/@handle URL/);
 assert.match(worker,/You can save up to 20 channels/);
});

test("frontend loads and saves cloud channels instead of treating browser storage as channel profiles",()=>{
 assert.match(app,/channel_doctor_channel_list/);
 assert.match(app,/channel_doctor_channel_create/);
 assert.match(app,/channel_doctor_channel_update/);
 assert.match(app,/channel_doctor_channel_archive/);
 assert.match(html,/id="channelRegisterForm"/);
 assert.match(html,/id="channelList"/);
});
