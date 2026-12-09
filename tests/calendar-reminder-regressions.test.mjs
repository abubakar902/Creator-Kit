import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const calendar = fs.readFileSync(path.join(root, "content-calendar/index.html"), "utf8");
const worker = fs.readFileSync(path.join(root, "cloudflare-worker/trivexaai-worker-auth.js"), "utf8");
const docs = fs.readFileSync(path.join(root, "docs/notification-event-contract.md"), "utf8");

function oneLineFunction(source, name) {
  const start = source.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + " function must exist");
  const newline = source.indexOf("\\n", start);
  const line = source.slice(start, newline < 0 ? source.length : newline);
  let depth = 0;
  for (let i = line.indexOf("{"); i < line.length; i++) {
    if (line[i] === "{") depth++;
    if (line[i] === "}" && --depth === 0) return line.slice(0, i + 1);
  }
  throw new Error("Could not extract " + name);
}

test("reminder timestamp stays fixed after the 9 AM local reminder time", () => {
  let now = Date.parse("2026-12-10T08:30:00Z");
  class FixedDate extends Date { static now() { return now; } }
  const source = oneLineFunction(calendar, "reminderMetadata");
  const reminderMetadata = vm.runInNewContext("(" + source + ")", {
    Date: FixedDate,
    Math,
    dateKey: value => String(value).slice(0, 10)
  });
  const item = {
    id: "calendar-item-001",
    title: "Product introduction",
    platform: "YouTube",
    plannedAt: "2026-12-10T12:00",
    status: "Draft",
    reminderEnabled: true
  };
  const beforeNine = reminderMetadata(item);
  now = Date.parse("2026-12-10T10:30:00Z");
  const afterNine = reminderMetadata(item);
  assert.equal(afterNine.remindAt, beforeNine.remindAt);
  assert.ok(afterNine.remindAt < afterNine.plannedAt);
});

test("an event scheduled before 9 AM uses its planned time as the reminder", () => {
  class FixedDate extends Date { static now() { return Date.parse("2026-12-10T06:00:00Z"); } }
  const reminderMetadata = vm.runInNewContext("(" + oneLineFunction(calendar, "reminderMetadata") + ")", {
    Date: FixedDate,
    Math,
    dateKey: value => String(value).slice(0, 10)
  });
  const item = { id: "calendar-item-002", title: "Early post", platform: "Instagram", plannedAt: "2026-12-10T07:00", status: "Idea", reminderEnabled: true };
  const result = reminderMetadata(item);
  assert.equal(result.remindAt, result.plannedAt);
});

test("adding a reusable preset immediately syncs the exact newly added items", () => {
  const added = [
    { id: "preset-item-001", title: "Weekly idea", platform: "YouTube", plannedAt: "2026-12-10T10:00", status: "Idea" },
    { id: "preset-item-002", title: "Midweek draft", platform: "Instagram", plannedAt: "2026-12-12T10:00", status: "Idea" }
  ];
  const syncCalls = [];
  const context = {
    pendingPreset: added.slice(),
    items: [],
    activity: [],
    Date: class { static now() { return 1000; } },
    confirm: () => true,
    persist: () => true,
    $: () => ({ close() {} }),
    render() {},
    showStatus() {},
    syncCalendarReminders(items) { syncCalls.push(items); return Promise.resolve(true); }
  };
  vm.runInNewContext("(" + oneLineFunction(calendar, "addPreset") + ")", context)();
  assert.equal(context.items.length, 2);
  assert.equal(syncCalls.length, 1);
  assert.deepEqual(Array.from(syncCalls[0]), added);
  assert.equal(context.pendingPreset.length, 0);
});

test("Worker only resets sent state when the planned timestamp changes", async () => {
  const start = worker.indexOf("async function upsertCalendarReminder(env,uid,item,now){");
  const end = worker.indexOf("\nasync function handleCalendarReminderSync", start);
  assert.ok(start >= 0 && end > start, "upsertCalendarReminder must exist");
  const source = worker.slice(start, end).trim();
  let sql = "";
  const upsert = vm.runInNewContext("(" + source + ")", {});
  const env = {
    TRIVEXA_DB: {
      prepare(statement) {
        sql = statement;
        return { bind() { return { run: async () => ({ success: true }) }; } };
      }
    }
  };
  await upsert(env, "uid-test", {
    active: true, itemId: "calendar-item-001", title: "Product introduction",
    platform: "YouTube", plannedAt: 1796904000, remindAt: 1796893200, status: "Draft"
  }, 1796800000);
  assert.ok(sql.includes("sent_at=CASE WHEN calendar_reminders.planned_at<>excluded.planned_at THEN NULL ELSE calendar_reminders.sent_at END"));
  assert.ok(!sql.includes("calendar_reminders.remind_at<>excluded.remind_at"));
});

test("long calendar titles are clamped in day cells while full titles remain in day details", () => {
  const eventTitleStart = calendar.indexOf(".event-title{display:-webkit-box;");
  const eventTitleEnd = calendar.indexOf("}", eventTitleStart);
  const eventTitle = calendar.slice(eventTitleStart, eventTitleEnd + 1);
  assert.ok(eventTitle.includes("-webkit-line-clamp:2"));
  assert.ok(eventTitle.includes("overflow-wrap:anywhere"));
  assert.ok(calendar.includes(".day-detail .item-title{"));
});

test("notification contract documents a fixed reminder timestamp and retry behavior", () => {
  assert.match(docs, /fixed 9:00 AM/);
  assert.match(docs, /never moves it forward/);
  assert.ok(worker.includes("UNIQUE(uid,dedupe_key)"));
  assert.ok(worker.includes("INSERT OR IGNORE INTO user_notifications"));
});

test("Worker and embedded calendar module pass JavaScript syntax checks", () => {
  const workerCheck = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: worker, encoding: "utf8" });
  assert.equal(workerCheck.status, 0, workerCheck.stderr || workerCheck.stdout);
  const scriptStart = calendar.indexOf('<script type="module">');
  const scriptEnd = calendar.indexOf("</script>", scriptStart);
  const script = scriptStart >= 0 && scriptEnd > scriptStart ? calendar.slice(scriptStart + '<script type="module">'.length, scriptEnd) : "";
  assert.ok(script, "calendar module script must exist");
  const calendarCheck = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: script, encoding: "utf8" });
  assert.equal(calendarCheck.status, 0, calendarCheck.stderr || calendarCheck.stdout);
});

test("Worker scheduled handler invokes the due-reminder delivery job", () => {
  assert.ok(worker.includes("async scheduled(controller,env,ctx)"));
  assert.ok(worker.includes("ctx.waitUntil(deliverDueCalendarReminders(env))"));
});
