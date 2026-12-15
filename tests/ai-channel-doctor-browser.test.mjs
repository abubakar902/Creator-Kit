import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../channel-doctor/index.html", import.meta.url), "utf8");
const source = (await readFile(new URL("../channel-doctor/app.js", import.meta.url), "utf8"))
  .replace(/^import .*?;\s*/m, "");

class Element {
  constructor(id = "") {
    this.id = id; this.hidden = false; this.disabled = false; this.checked = false;
    this.value = ""; this.files = []; this.children = []; this.style = {};
    this.listeners = {}; this.textContent = ""; this.innerHTML = ""; this.className = "";
    this.classList = { add() {}, remove() {}, toggle() {} }; this.attributes = {};
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  async fire(type, event = {}) {
    const payload = { preventDefault() {}, target: this, ...event };
    if (typeof this[`on${type}`] === "function") await this[`on${type}`](payload);
    for (const fn of this.listeners[type] || []) await fn(payload);
  }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; }
  scrollIntoView() {}
  focus() { this.focused = true; }
  click() { this.clicked = true; }
}
function makeBrowser({ accessError = null, auditResult = null, providerDiagnosticsAvailable = false, diagnosticResult = null, checkupStatus = { eligible:true, reason:"first_checkup" } } = {}) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(x => x[1]);
  const elements = Object.fromEntries([...new Set(ids)].map(id => [id, new Element(id)]));
  for (const match of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)) {
    if (/\shidden(?:\s|>)/.test(match[0])) elements[match[1]].hidden = true;
  }
  elements.registeredChannelSelect.value = "test-channel-id";
  const store = new Map();
  const calls = [];
  const createdElements = [];
  const sandbox = {
    document: {
      getElementById: id => elements[id] ||= new Element(id),
      createElement: tag => { const el = new Element(tag); createdElements.push(el); return el; }
    },
    localStorage: {
      getItem: key => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, value)
    },
    FormData: class { constructor(form) { this.values = form.values; } get(k) { return this.values[k] ?? ""; } },
    auth: { currentUser: { uid: "test-user" } },
    authReady: Promise.resolve(),
    workerRequest: async payload => {
      calls.push(payload);
      if (payload.action === "channel_doctor_workspace_access") {
        if (accessError) throw accessError;
        return { ok: true, allowed: true, access: "approved", providerDiagnosticsAvailable };
      }
      if (payload.action === "channel_doctor_channel_list") return { channels: [{ id: "test-channel-id", channelName: "Sample Channel", niche: "Technology", channelUrl: "", language: "English", format: "Shorts", description: "A channel for beginners", audience: "", goal: "Build a consistent content strategy", subscribers: null, averageViews: null, profileDetails: {recentVideos:["How to start coding"],competitors:[],totalVideos:12} }] };
      if (payload.action === "channel_doctor_checkup_status") return checkupStatus;
      if (payload.action === "channel_doctor_provider_diagnostic") {
        return diagnosticResult || { ok: true, auditQuotaUsed: false, providers: { gemini: { ok: true, configured: true, message: "Connected" }, openrouter: { ok: true, configured: true, message: "Connected" } }, message: "Provider check completed." };
      }
      return auditResult || { provider: "free-tier", report: { scores: {}, sections: { overview: "Test overview" } } };
    },
    alert: message => { sandbox.lastAlert = message; },
    confirm: () => true,
    navigator: { clipboard: { writeText: async text => { sandbox.copied = text; } } },
    Blob: class { constructor(parts, options) { this.parts = parts; this.type = options.type; } },
    URL: { createObjectURL: () => "blob:test", revokeObjectURL() {} },
    crypto: { randomUUID: () => "test-report-id" },
    Date, Math, JSON, String, Number, Array, Object, Error, RegExp, Promise, AbortController,
    setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {},
  };
  sandbox.window = sandbox;
  vm.runInNewContext(source, sandbox, { filename: "channel-doctor/app.js" });
  sandbox.createdElements = createdElements;
  return { elements, store, calls, sandbox };
}
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
async function openWorkspace(browser) {
  const start = browser.sandbox.createdElements.find(el => el.textContent === "Open Health Center");
  assert.ok(start?.onclick, "Open Health Center control was not rendered.");
  await start.onclick();
  await settle();
}

test("signed-in approved workspace opens; denied access shows the blocked state", async () => {
  const allowed = makeBrowser();
  await settle();
  assert.equal(allowed.elements.loading.hidden, true);
  assert.equal(allowed.elements.app.hidden, false);
  assert.equal(allowed.elements.blocked.hidden, true);

  const denied = makeBrowser({ accessError: Object.assign(new Error("Advanced access required"), { code: "ADVANCED_ACCESS_REQUIRED" }) });
  await settle();
  assert.equal(denied.elements.app.hidden, true);
  assert.equal(denied.elements.blocked.hidden, false);
  assert.match(denied.elements.blockedTitle.textContent, /Advanced Access Required/);
});

test("one-click checkup requires consent before calling the audit service", async () => {
  const browser = makeBrowser();
  const { elements, calls, sandbox } = browser;
  await settle();
  await openWorkspace(browser);
  await elements.runAudit.fire("click");
  assert.equal(calls.filter(x => x.action === "channel_doctor_audit").length, 0);
  assert.equal(elements.consent.focused, true);
  elements.consent.checked = true;
  await elements.runAudit.fire("click");
  assert.equal(calls.filter(x => x.action === "channel_doctor_audit").length, 1);
  assert.equal(sandbox.lastAlert, undefined);
});

test("successful audit saves a UID-scoped report and renders it", async () => {
  const { elements, store, calls, sandbox } = makeBrowser();
  await settle();
  await openWorkspace({sandbox});
  elements.consent.checked = true;
  await elements.runAudit.fire("click");
  assert.equal(calls.filter(x => x.action === "channel_doctor_audit").length, 1, "Audit request was not sent. Alert: " + String(sandbox.lastAlert || "none"));
  assert.equal(elements.reportPage.hidden, false);
  assert.equal(elements.reportPage.hidden, false);
  assert.equal(elements.report.hidden, false);
  assert.equal(elements.reportTitle.textContent, "Sample Channel");
  const saved = JSON.parse(store.get("trivexaai-channel-doctor-v1:test-user"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, "test-report-id");
  assert.equal(elements.runAudit.disabled, false);
  assert.equal(elements.progress.hidden, true);
});

test("copy, export, single-delete and clear-all controls are interactive", async () => {
  const { elements, store, sandbox, calls } = makeBrowser();
  await settle();
  await openWorkspace({sandbox});
  elements.consent.checked = true;
  await elements.runAudit.fire("click");
  assert.equal(calls.filter(x => x.action === "channel_doctor_audit").length, 1, "Copy test audit request was not sent. Alert: " + String(sandbox.lastAlert || "none"));

  await elements.copyReport.fire("click");
  assert.match(sandbox.copied, /AI CHANNEL DOCTOR REPORT/);

  await elements.downloadReport.fire("click");
  assert.equal(sandbox.createdElements.some(el => el.clicked && el.download === "TrivexaAI-Channel-Doctor-Report.txt"), true);

  await elements.deleteReport.fire("click");
  assert.equal(JSON.parse(store.get("trivexaai-channel-doctor-v1:test-user")).length, 0);
  assert.equal(elements.report.hidden, true);

  // Create one report again, then exercise the clear-all confirmation path.
  await elements.runAudit.fire("click");
  await elements.clearReports.fire("click");
  assert.equal(JSON.parse(store.get("trivexaai-channel-doctor-v1:test-user")).length, 0);
});

test("owner-only Gemini 3.1 Flash-Lite diagnostic button is shown only when the Worker grants it", async () => {
  const owner = makeBrowser({ providerDiagnosticsAvailable: true });
  await settle();
  assert.equal(owner.elements.providerDiagnostics.hidden, false);
  await owner.elements.runProviderDiagnostic.fire("click");
  assert.equal(owner.calls.filter(x => x.action === "channel_doctor_provider_diagnostic").length, 1);
  assert.match(owner.elements.providerDiagnosticResult.textContent, /Gemini 3.1 Flash-Lite: PASSED/);
  assert.match(owner.elements.providerDiagnosticResult.textContent, /Channel Doctor audit quota used: No/);
  assert.equal(owner.calls.filter(x => x.action === "channel_doctor_audit").length, 0);

  const regular = makeBrowser();
  await settle();
  assert.equal(regular.elements.providerDiagnostics.hidden, true);
});

test("HTML collects report context once during channel registration", () => {
  assert.match(html, /id="registerName"[^>]*required/);
  assert.match(html, /id="registerNiche"[^>]*required/);
  assert.match(html, /id="consent"[^>]*required/);
  assert.match(html, /id="registerRecentVideos"/);
  assert.match(html, /id="registerCompetitors"/);
  assert.match(html, /id="registerTotalVideos"/);
});

test("report question area is only inside the separate report page",()=>{
  assert.match(html,/id="reportPage" class="report-page" hidden/);
  assert.match(html,/id="reportConversationMessages"/);
  assert.match(html,/id="backFromReport"/);
  assert.doesNotMatch(html,/id="answerMissingEvidence"/);
});

test("missing evidence is summarized once and optional competitor or thumbnail uploads are not warnings", () => {
  assert.match(source, /Missing information summary/);
  assert.match(source, /excluded from the relevant rubric scores/);
  assert.match(source, /see summary below/);
  assert.doesNotMatch(source, /No competitor channels were supplied, so competitor positioning was not assessed/);
  assert.doesNotMatch(source, /No thumbnail files were provided\. Thumbnail visual quality was not checked/);
});

test("Run Checkup stays disabled before the scheduled date and no audit request is sent", async () => {
  const browser = makeBrowser({ checkupStatus: { eligible:false, reason:"not_due_yet", dueDate:"2027-01-12" } });
  await settle();
  await openWorkspace(browser);
  assert.equal(browser.elements.runAudit.disabled, true);
  assert.match(browser.elements.checkupScheduleStatus.textContent, /2027-01-12/);
  browser.elements.consent.checked = true;
  await browser.elements.runAudit.fire("click");
  assert.equal(browser.calls.filter(x => x.action === "channel_doctor_audit").length, 0);
});

test("Run Checkup becomes enabled only when the Worker reports the scheduled date is today", async () => {
  const browser = makeBrowser({ checkupStatus: { eligible:true, reason:"due_today", dueDate:"2026-12-15" } });
  await settle();
  await openWorkspace(browser);
  assert.equal(browser.elements.runAudit.disabled, false);
  assert.match(browser.elements.checkupScheduleStatus.textContent, /due today/i);
  assert.equal(browser.calls.filter(x => x.action === "channel_doctor_checkup_status").length >= 1, true);
});
