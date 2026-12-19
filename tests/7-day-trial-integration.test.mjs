import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const worker=read("cloudflare-worker/trivexaai-worker-auth.js");
const client=read("auth/auth-client.js");
const account=read("auth/account.html");
const loginPage=read("auth/login.html");
const admin=read("auth/admin.html");
const migration=read("auth/migrations/2026-12-18-trial-system.sql");
const managementMigration=read("auth/migrations/2026-12-18-full-trial-management.sql");

test("email signup collects and persists a display name only in create-account mode",()=>{
  const signup=client.slice(client.indexOf("export async function signUpWithEmail"),client.indexOf("export async function signInWithEmail"));
  assert.ok(client.includes("updateProfile"));
  assert.ok(signup.includes("updateProfile(credential.user,{displayName})"));
  assert.ok(signup.includes("displayName.length<2||displayName.length>120"));
  assert.ok(worker.includes('String(c.name||"").slice(0,120)'));
  assert.ok(loginPage.includes('displayNameLabel.hidden=mode!=="signup"'));
  assert.ok(loginPage.includes('displayName.required=mode==="signup"'));
  assert.ok(loginPage.includes('await signUpWithEmail(value,secret,name)'));
  assert.ok(loginPage.includes('id="displayName"')&&loginPage.includes('required hidden'));
});

test("Google and email signup register trial proof without relying on client-only eligibility",()=>{
  for(const value of ["identitytoolkit.googleapis.com/v1/accounts:lookup","body.isNewSignup!==true","trial_register_signup_intent","createdAt<now-604800"])assert.ok(worker.includes(value));
  for(const value of ['registerTrialSignup(credential.user,"google.com")','registerTrialSignup(credential.user,"password")','activatePendingTrial(credential.user)'])assert.ok(client.includes(value));
});

test("server enforces exactly 168 hours for automatic and admin trials",()=>{
  assert.ok(worker.includes("now+604800"));
  assert.ok(worker.includes("expires=now+604800"));
  assert.ok(worker.includes("ADVANCED_ACCESS_REQUIRED"));
  assert.ok(migration.includes("CHECK(expires_at = started_at + 604800)"));
  assert.ok(managementMigration.includes("CHECK(expires_at = started_at + 604800)"));
});

test("browser device can be claimed only once and old records are preserved",()=>{
  assert.ok(worker.includes("WHERE device_hash=? AND trial_used_at IS NULL"));
  assert.ok(worker.includes("device_already_used"));
  assert.ok(migration.includes("ON DELETE RESTRICT"));
  assert.doesNotMatch(migration,/DROP TABLE|DELETE FROM trial_accounts|UPDATE trial_accounts SET expires_at/);
  assert.ok(managementMigration.includes("INSERT OR IGNORE INTO trial_access"));
});

test("account dashboard and Admin Console expose separate System Trial and Admin Trial sections",()=>{
  for(const value of ["trialCountdown","setInterval(tick,1000)","Your Premium trial is active"])assert.ok(account.includes(value));
  for(const value of ["admin_trial_overview","Admin Trial","System Trial","admin_trial_grant","admin_trial_cancel","All Access Records","Trial Not Granted","Device History","Complete Trial Activity &amp; Admin History"])assert.ok(admin.includes(value));
  assert.doesNotMatch(admin,/resetTrial|extendTrial|deleteTrial/);
});

test("device claim and automatic trial account creation remain atomic",()=>{
  const activation=worker.slice(worker.indexOf("async function activateTrial("),worker.indexOf("\nasync function getTrialStatus"));
  assert.ok(activation.includes("const results=await env.TRIVEXA_DB.batch(["));
  assert.ok(activation.includes("WHERE changes()=1"));
  assert.ok(activation.includes("results[0].meta.changes!==1"));
});

test("trial verification failures cannot block account creation, verification email or login",()=>{
  const signup=client.slice(client.indexOf("export async function signUpWithEmail"),client.indexOf("export async function signInWithEmail"));
  const login=client.slice(client.indexOf("export async function signInWithEmail"),client.indexOf("export async function resendEmailVerification"));
  assert.ok(signup.includes('await registerTrialSignup(credential.user,"password")'));
  assert.ok(signup.includes("await sendEmailVerification(credential.user,emailVerificationSettings())"));
  assert.ok(signup.indexOf("await sendEmailVerification")>signup.indexOf("await registerTrialSignup"));
  assert.ok(client.includes("Trial eligibility check deferred; signup continues"));
  assert.ok(login.includes("Trial checks are isolated from authentication"));
  assert.doesNotMatch(login,/await signOut\(auth\);throw error/);
});

test("manual grants and cancellations use the same authoritative access state",()=>{
  for(const value of ['if(a==="admin_trial_grant")','if(a==="admin_trial_cancel"',"INSERT INTO trial_access","UPDATE trial_access SET status='cancelled'","getTrialStatus(env,user,Math.floor(Date.now()/1000))"])assert.ok(worker.includes(value));
  assert.doesNotMatch(worker,/SELECT expires_at FROM trial_accounts WHERE uid=\?/);
  for(const value of ["CREATE TABLE IF NOT EXISTS trial_access","CREATE TABLE IF NOT EXISTS trial_access_events","idx_trial_access_status_expiry","idx_trial_access_events_uid_created"])assert.ok(managementMigration.includes(value));
});

test("expired and cancelled trials hide the account card and notify once per trial",()=>{
  assert.ok(account.includes('trialCard.hidden=true;'));
  assert.ok(account.includes('workerRequest({action:"auth_me"})'));
  assert.doesNotMatch(account,/trial\.status==="expired"|trial\.status==="cancelled"|Free trial not available/);
  assert.ok(worker.includes('title:"Premium Trial Expired"'));
  assert.ok(worker.includes('dedupeKey:"trial-expired:"+String(row.access_id||"unknown")'));
  assert.ok(worker.includes('dedupeKey:"trial-expired:legacy:"+String(legacy.started_at)'));
  assert.ok(worker.includes('dedupeKey:"admin-trial-cancel:"+current.access_id'));
  assert.ok(worker.includes('dedupeKey:"admin-trial-grant:"+accessId'));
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
