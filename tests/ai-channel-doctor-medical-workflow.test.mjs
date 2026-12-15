import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const worker=await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js",import.meta.url),"utf8");
const app=await readFile(new URL("../channel-doctor/app.js",import.meta.url),"utf8");
const html=await readFile(new URL("../channel-doctor/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../channel-doctor/styles.css",import.meta.url),"utf8");

test("medical records schema covers every approved workflow object",()=>{
 for(const table of ["channel_doctor_channels","channel_doctor_cases","channel_doctor_checkups","channel_doctor_treatments","channel_doctor_conversations","channel_doctor_followups"])assert.ok(worker.includes("CREATE TABLE IF NOT EXISTS "+table));
});

test("all personal record actions use verified account ownership",()=>{
 for(const action of ["channel_doctor_channel_list","channel_doctor_channel_create","channel_doctor_channel_update","channel_doctor_channel_archive","channel_doctor_medical_history","channel_doctor_conversation","channel_doctor_treatment_update","channel_doctor_case_reopen"])assert.ok(worker.includes(action));
 assert.match(worker,/WHERE id=\? AND uid=\?/);
 assert.match(worker,/WHERE uid=\? AND channel_id=\?/);
});

test("audit flow remains Gemini-only and saves server-computed health records",()=>{
 const audit=worker.slice(worker.indexOf('if (body.action === "channel_doctor_audit")'),worker.indexOf("CREATOR INTELLIGENCE —"));
 assert.match(audit,/gemini-3\.5-flash-lite/);
 assert.match(audit,/gemini-3\.1-flash-lite/);
 assert.doesNotMatch(audit,/OPENROUTER/);
 assert.match(audit,/scoreCoverage >= 80/);
 assert.match(audit,/INSERT INTO channel_doctor_checkups/);
 assert.match(audit,/INSERT INTO channel_doctor_treatments/);
 assert.match(audit,/INSERT INTO channel_doctor_followups/);
});

test("frontend provides cloud channel registration, treatment tracking and PDF exports",()=>{
 for(const id of ["channelRegisterForm","channelList","registeredChannelSelect","medicalHistoryPanel","doctorConversationForm","exportPdf","exportMedicalPdf"])assert.ok(html.includes('id="'+id+'"'));
 assert.match(app,/How your checkup score changed/);
 assert.match(app,/Open full report/);
 assert.match(worker,/sections:report\.sections\|\|\{\}/);
 assert.match(app,/Saved activity · Newest first/);
 assert.match(app,/channel_doctor_case_reopen/);
 assert.match(css,/@media print/);
});

test("Doctor audit explicitly requests evidence-backed treatments, not obsolete 7/30-day plans",()=>{
 const audit=worker.slice(worker.indexOf('if (body.action === "channel_doctor_audit")'),worker.indexOf("CREATOR INTELLIGENCE —"));
 assert.match(audit,/treatments \(array of 1-5 objects/);
 assert.match(audit,/followupDays 7-60/);
 assert.doesNotMatch(audit,/plan7|plan30|includePlan/);
 assert.match(audit,/category:"tools",title:"Channel Doctor follow-up scheduled"/);
});

test("saved channel selection fills the audit form and explains cloud history versus local cache",()=>{
 assert.match(app,/function applyChannelProfile\(ch\)/);
 assert.match(app,/const selected=\$\("registeredChannelSelect"\)\.value/);
 assert.match(app,/const ch=\(result\.channels\|\|\[\]\)\.find\(x=>x\.id===selected\)/);
 assert.match(app,/applyChannelProfile\(ch\)/);
 assert.match(html,/CLOUD MEDICAL HISTORY · LOCAL REPORT CACHE/);
 assert.match(html,/clearing browser data removes only that local cache, not your cloud medical history/i);
 assert.doesNotMatch(html,/includePlan|OpenRouter backup/i);
 assert.match(app,/const save=x=>\{try\{localStorage\.setItem\(key\(\),JSON\.stringify\(x\.slice\(0,25\)\)\);return true\}catch\{return false\}\}/);
 assert.match(app,/Your cloud medical record is saved\. This browser could not keep a local report copy\./);
});

test("channel profile editing uses the dedicated accessible form, not browser prompts",()=>{
 assert.match(app,/function openRegister\(ch=null\)/);
 assert.match(app,/edit\.onclick=\(\)=>openRegister\(ch\)/);
 assert.match(app,/channel_doctor_channel_update/);
 assert.match(html,/id="registerHeading"/);
 assert.match(html,/id="registerUrlHelp"/);
 assert.match(app,/registerUrl"\)\.disabled=!!editingChannelId/);
 assert.doesNotMatch(app,/prompt\(/);
});
test("care dashboard displays an actionable next follow-up due date and refreshes after checkup",()=>{
 assert.match(app,/Math\.ceil\(\(Number\(upcoming\[0\]\.due_at\)\*1000-Date\.now\(\)\)\/86400000\)/);
 assert.match(app,/Due today — your review is due today/);
 assert.match(app,/day\(s\) overdue/);
 assert.match(app,/await openMedicalHistory\(savedChannelId\);await refreshCheckupEligibility\(savedChannelId\);await showReportPage\(r\)/);
});
test("saved-history reports do not claim missing thumbnails or competitors without original evidence",()=>{
 assert.match(app,/Thumbnail submission details are unavailable in this saved-history view/);
 assert.match(app,/Competitor comparison details are unavailable in this saved-history view/);
 assert.match(app,/Missing information summary/);
  assert.match(app,/Original input details are unavailable in this saved-history view/);
});


test("recent local report copies are visible in the channel library and refreshed on return",()=>{
 assert.match(app,/async function init\(\)[\s\S]*?\$\("localReportsSection"\)\.hidden=false;savedList\(\)/);
 assert.match(app,/function showChannelLibrary\(\)[\s\S]*?\$\("localReportsSection"\)\.hidden=false;savedList\(\)/);
 assert.match(app,/function openChannelWorkspace\(ch\)[\s\S]*?\$\("localReportsSection"\)\.hidden=true/);
 assert.match(app,/function savedList\(\)[\s\S]*?b\.textContent="Open report"/);
 assert.match(html,/id="localReportsSection"/);
 assert.match(html,/id="savedReports"/);
 assert.match(html,/id="clearReports"/);
});

test("channel profile stores reusable report context and one-click checkup is the only audit action",()=>{
 for(const id of ["registerRecentVideos","registerCompetitors","registerTotalVideos","runAudit","consent"])assert.ok(html.includes('id="'+id+'"'));
 assert.match(html,/Help with Better Report/);
 assert.match(html,/Recommended: 5–10/);
 assert.match(html,/id="runAudit" type="button"[\s\S]*?Run Checkup/);
 assert.doesNotMatch(html,/id="auditForm"/);
 assert.doesNotMatch(html,/id="recentVideos"/);
 assert.doesNotMatch(html,/id="competitors"/);
 assert.match(app,/async function run\(\)/);
 assert.match(app,/action:"channel_doctor_channel_list"/);
 assert.match(app,/profileDetails\|\|\{\}/);
 assert.match(app,/recentVideos:rawTitles/);
 assert.match(app,/competitors:rawCompetitors/);
 assert.match(app,/action:"channel_doctor_audit",toolId:"channel-doctor",channelId:savedChannelId,input,evidence/);
 assert.match(worker,/recent_videos_json/);
 assert.match(worker,/profileDetails:/);
 assert.match(worker,/totalVideos/);
});

test("retired audit form and per-checkup data entry are not referenced by the app",()=>{assert.doesNotMatch(app,/auditForm|thumbnailFiles/);assert.match(html,/Run Checkup/);assert.match(html,/Help with Better Report/);});

test("reports open as a separate page with report-linked Q&A and no pre-report question banner",()=>{
 assert.match(html,/id="reportPage" class="report-page" hidden/);
 assert.match(html,/id="backFromReport"/);
 assert.match(html,/id="reportConversationMessages"/);
 assert.ok(html.indexOf('id="reportContent"')<html.indexOf('id="reportConversationMessages"'));
 assert.doesNotMatch(html,/id="answerMissingEvidence"/);
 assert.match(app,/function closeReportPage\(\)/);
 assert.match(app,/window\.addEventListener\("popstate"/);
 assert.match(app,/returnHistoryVisible=!\$\("medicalHistoryPanel"\)\.hidden/);
});
test("report Q&A is bound to the selected checkup and its own conversation history",()=>{
 assert.match(app,/checkupId:response\.checkup\?\.id\|\|null/);
 assert.match(app,/checkup_id===r\.checkupId/);
 assert.match(app,/checkupId:active\.checkupId/);
 assert.match(worker,/WHERE id=\? AND channel_id=\? AND uid=\?/);
 assert.match(worker,/checkup_id=\? ORDER BY created_at DESC LIMIT 12/);
 assert.match(worker,/CHECKUP REPORT:/);
});

test("checkup scheduling is enforced by the Worker and a checkup can run only on the exact due date",()=>{
 assert.match(worker,/channel_doctor_checkup_status/);
 assert.match(worker,/getChannelDoctorCheckupEligibility/);
 assert.match(worker,/dueAt >= todayStart && dueAt < tomorrowStart/);
 assert.match(worker,/CHECKUP_NOT_DUE/);
 assert.match(worker,/case_reopen_required/);
 assert.match(worker,/due_date_passed/);
 assert.match(app,/action:"channel_doctor_checkup_status",channelId/);
 assert.match(app,/button\.disabled=!data\.eligible/);
 assert.match(app,/if\(!eligibility\?\.eligible\)return/);
 assert.match(html,/id="runAudit" type="button"[^>]*disabled/);
 assert.match(html,/id="checkupScheduleStatus"/);
});

test("test-shifted due dates are repaired once per active case without deleting medical history",()=>{
 assert.match(worker,/CREATE TABLE IF NOT EXISTS channel_doctor_due_date_repairs/);
 assert.match(worker,/Math\.min\(\.\.\.dates\)/);
 assert.match(worker,/UPDATE channel_doctor_followups SET due_at=\?,status=\?,updated_at=\?/);
 assert.match(worker,/INSERT INTO channel_doctor_due_date_repairs/);
 assert.match(worker,/CREATE TABLE IF NOT EXISTS channel_doctor_checkup_claims/);
 assert.match(worker,/CHECKUP_IN_PROGRESS/);
 assert.match(worker,/DELETE FROM channel_doctor_checkup_claims WHERE claim_key=\? AND uid=\?/);
 assert.match(worker,/DELETE FROM channel_doctor_checkup_claims WHERE claimed_at</);
 const eligibility=worker.slice(worker.indexOf("async function getChannelDoctorCheckupEligibility"),worker.indexOf("\nasync function ",worker.indexOf("async function getChannelDoctorCheckupEligibility")+20));
 assert.ok(eligibility.length>0,"checkup eligibility helper must be present");
 assert.doesNotMatch(eligibility,/DELETE FROM channel_doctor_checkups/);
 assert.doesNotMatch(eligibility,/DELETE FROM channel_doctor_treatments/);
 assert.doesNotMatch(eligibility,/DELETE FROM channel_doctor_conversations/);
});

test("premium visual polish keeps report Q&A and responsive layouts intact",()=>{
 assert.match(css,/Premium Channel Doctor visual system/);
 assert.match(css,/\.conversation-message\.doctor/);
 assert.match(css,/\.conversation-message\.creator/);
 assert.match(css,/@media\(max-width:520px\)/);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(html,/id="reportConversationMessages"/);
 assert.match(html,/id="doctorConversationForm"/);
});

test("checkup scheduling is enforced by the Worker and a checkup can run only on the exact due date",()=>{
 assert.match(worker,/channel_doctor_checkup_status/);
 assert.match(worker,/getChannelDoctorCheckupEligibility/);
 assert.match(worker,/dueAt >= todayStart && dueAt < tomorrowStart/);
 assert.match(worker,/CHECKUP_NOT_DUE/);
 assert.match(worker,/case_reopen_required/);
 assert.match(worker,/due_date_passed/);
 assert.match(app,/action:"channel_doctor_checkup_status",channelId/);
 assert.match(app,/button\.disabled=!data\.eligible/);
 assert.match(app,/if\(!eligibility\?\.eligible\)return/);
 assert.match(html,/id="runAudit" type="button"[^>]*disabled/);
 assert.match(html,/id="checkupScheduleStatus"/);
});

test("test-shifted due dates are repaired once per active case without deleting medical history",()=>{
 assert.match(worker,/CREATE TABLE IF NOT EXISTS channel_doctor_due_date_repairs/);
 assert.match(worker,/Math\.min\(\.\.\.dates\)/);
 assert.match(worker,/UPDATE channel_doctor_followups SET due_at=\?,status=\?,updated_at=\?/);
 assert.match(worker,/INSERT INTO channel_doctor_due_date_repairs/);
 assert.match(worker,/CREATE TABLE IF NOT EXISTS channel_doctor_checkup_claims/);
 assert.match(worker,/CHECKUP_IN_PROGRESS/);
 assert.match(worker,/DELETE FROM channel_doctor_checkup_claims WHERE claim_key=\? AND uid=\?/);
 assert.match(worker,/DELETE FROM channel_doctor_checkup_claims WHERE claimed_at</);
 const eligibility=worker.slice(worker.indexOf("async function getChannelDoctorCheckupEligibility"),worker.indexOf("\nasync function ",worker.indexOf("async function getChannelDoctorCheckupEligibility")+20));
 assert.ok(eligibility.length>0,"checkup eligibility helper must be present");
 assert.doesNotMatch(eligibility,/DELETE FROM channel_doctor_checkups/);
 assert.doesNotMatch(eligibility,/DELETE FROM channel_doctor_treatments/);
 assert.doesNotMatch(eligibility,/DELETE FROM channel_doctor_conversations/);
});

test("premium visual polish keeps report Q&A and responsive layouts intact",()=>{
 assert.match(css,/Premium Channel Doctor visual system/);
 assert.match(css,/\.conversation-message\.doctor/);
 assert.match(css,/\.conversation-message\.creator/);
 assert.match(css,/@media\(max-width:520px\)/);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(html,/id="reportConversationMessages"/);
 assert.match(html,/id="doctorConversationForm"/);
});
