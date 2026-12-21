import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const auth=readFileSync(new URL("../auth/auth-client.js",import.meta.url),"utf8");
const login=readFileSync(new URL("../auth/login.html",import.meta.url),"utf8");
const setup=readFileSync(new URL("../AUTH-SETUP.md",import.meta.url),"utf8");

test("Firebase verification continues to use the built-in email action handler",()=>{
  assert.match(auth,/sendEmailVerification\(credential\.user,emailVerificationSettings\(\)\)/);
  assert.match(auth,/handleCodeInApp:false/);
  assert.match(auth,/new URL\("\.\/login\.html\?verified=1",import\.meta\.url\)/);
});

test("unverified email accounts remain blocked from password sign-in",()=>{
  assert.match(auth,/if\(!credential\.user\.emailVerified\)[\s\S]*?EMAIL_NOT_VERIFIED/);
  assert.match(auth,/sendEmailVerification\(credential\.user,emailVerificationSettings\(\)\)/);
});

test("verification success has a branded continuation screen",()=>{
  assert.match(login,/Email verified successfully/);
  assert.match(login,/Continue to sign in/);
  assert.match(login,/verifiedLanding/);
});

test("resend verification is protected by a persistent 60-second cooldown",()=>{
  assert.match(login,/startResendCooldown\(value\)/);
  assert.match(login,/seconds=60/);
  assert.match(login,/localStorage\.setItem\(key,String\(until\)\)/);
  assert.match(login,/Resend available in/);
});

test("Firebase setup documents free template limits and branded sender guidance",()=>{
  assert.match(setup,/sender name to `TrivexaAI`/);
  assert.match(setup,/does not allow editing the verification message body/);
  assert.match(setup,/no SMTP provider is used/);
});
