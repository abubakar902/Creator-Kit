import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const worker=read("cloudflare-worker/trivexaai-worker-auth.js");
const client=read("auth/auth-client.js");
const account=read("auth/account.html");
const admin=read("auth/admin.html");
const migration=read("auth/migrations/2026-12-18-trial-system.sql");

test("both signup providers require Firebase-side new-account proof before a trial intent is recorded",()=>{
 assert.match(worker,/identitytoolkit\.googleapis\.com\/v1\/accounts:lookup/);
 assert.match(worker,/Math\.abs\(lastLoginAt-createdAt\)>300/);
 assert.match(worker,/Math\.abs\(Number\(claims\.auth_time\)-createdAt\)>600/);
 assert.match(worker,/body\.isNewSignup!==true/);
 assert.match(client,/registerTrialSignup\(credential\.user,"google\.com"\)/);
 assert.match(client,/registerTrialSignup\(credential\.user,"password"\)/);
 assert.match(client,/activatePendingTrial\(credential\.user\)/);
});

test("trial access is calculated by the server and expires at the exact UTC epoch",()=>{
 assert.match(worker,/now\+604800/);
 assert.match(worker,/expires_at\|\|0\)>Math\.floor\(Date\.now\(\)\/1000\)/);
 assert.match(worker,/trial_activate/);
 assert.match(worker,/ADVANCED_ACCESS_REQUIRED/);
 assert.match(migration,/CHECK\(expires_at = started_at \+ 604800\)/);
});

test("one browser device can claim a trial only once and account history is retained",()=>{
 assert.match(worker,/WHERE device_hash=\? AND trial_used_at IS NULL/);
 assert.match(worker,/device_already_used/);
 assert.match(migration,/ON DELETE RESTRICT/);
 assert.doesNotMatch(migration,/DROP TABLE|DELETE FROM trial_accounts|UPDATE trial_accounts SET expires_at/);
});

test("account dashboard and admin console expose trial monitoring without reset controls",()=>{
 assert.match(account,/trialCountdown/);
 assert.match(account,/setInterval\(tick,1000\)/);
 assert.match(admin,/admin_trial_overview/);
 assert.match(admin,/Account Trials/);
 assert.match(admin,/Device History/);
 assert.match(admin,/Trial Activity &amp; Errors/);
 assert.doesNotMatch(admin,/resetTrial|extendTrial|deleteTrial/);
});
