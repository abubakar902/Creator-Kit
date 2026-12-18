import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const worker=read("cloudflare-worker/trivexaai-worker-auth.js"),client=read("auth/auth-client.js"),account=read("auth/account.html"),admin=read("auth/admin.html"),migration=read("auth/migrations/2026-12-18-trial-system.sql");

test("Google and email signup both require server-verified new-account proof",()=>{
 for(const value of ["identitytoolkit.googleapis.com/v1/accounts:lookup","lastLoginAt-createdAt","claims.auth_time","body.isNewSignup!==true","trial_register_signup_intent"])assert.ok(worker.includes(value));
 for(const value of ['registerTrialSignup(credential.user,"google.com")','registerTrialSignup(credential.user,"password")','activatePendingTrial(credential.user)'])assert.ok(client.includes(value));
});
test("server enforces a fixed 168-hour trial and exact expiry",()=>{
 assert.ok(worker.includes("now+604800"));
 assert.ok(worker.includes("expires_at||0)>Math.floor(Date.now()/1000)"));
 assert.ok(worker.includes("ADVANCED_ACCESS_REQUIRED"));
 assert.ok(migration.includes("CHECK(expires_at = started_at + 604800)"));
});
test("browser device can be claimed only once and account records are permanent",()=>{
 assert.ok(worker.includes("WHERE device_hash=? AND trial_used_at IS NULL"));
 assert.ok(worker.includes("device_already_used"));
 assert.ok(migration.includes("ON DELETE RESTRICT"));
 assert.doesNotMatch(migration,/DROP TABLE|DELETE FROM trial_accounts|UPDATE trial_accounts SET expires_at/);
});
test("account dashboard and Admin Console expose trial monitoring without manual resets",()=>{
 for(const value of ["trialCountdown","setInterval(tick,1000)"])assert.ok(account.includes(value));
 for(const value of ["admin_trial_overview","Account Trials","Device History","Trial Activity &amp; Errors"])assert.ok(admin.includes(value));
 assert.doesNotMatch(admin,/resetTrial|extendTrial|deleteTrial/);
});

test("device claim and trial account creation are atomic to prevent consuming a device without a trial",()=>{
 const activation=worker.slice(worker.indexOf("async function activateTrial("),worker.indexOf("\\nasync function getTrialStatus"));
 assert.ok(activation.includes("const results=await env.TRIVEXA_DB.batch(["));
 assert.ok(activation.includes("WHERE changes()=1"));
 assert.ok(activation.includes("results[0].meta.changes!==1"));
});
test("account, login and admin inline scripts parse after the UI integration",()=>{
 for(const path of ["auth/account.html","auth/login.html","auth/admin.html"]){
  const html=read(path),scripts=[...html.matchAll(new RegExp("<script[^>]*>([\\s\\S]*?)</script>","gi"))];
  for(const match of scripts){
   const source=match[1].replace(new RegExp("^\\s*import[^\\n]*;\\s*$","gm"),"");
   if(source.trim())assert.doesNotThrow(()=>new vm.Script("(async()=>{"+String.fromCharCode(10)+source+String.fromCharCode(10)+"})()",{filename:path}),path);
  }
 }
});
