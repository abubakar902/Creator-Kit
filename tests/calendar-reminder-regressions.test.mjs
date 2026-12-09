import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const calendar = fs.readFileSync(path.join(root, "content-calendar/index.html"), "utf8");
const worker = fs.readFileSync(path.join(root, "cloudflare-worker/trivexaai-worker-auth.js"), "utf8");
const docs = fs.readFileSync(path.join(root, "docs/notification-event-contract.md"), "utf8");

function oneLineFunction(source, name) {
  const match = source.match(new RegExp("function " + name + "\\([^\\n]*"));
  assert.ok(match, name + " function must exist");
  const line = match[0];
  const open = line.indexOf("{");
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let i = open; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\\\") escaped = true;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    if (ch === "}" && --depth === 0) return line.slice(0, i + 1);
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
  assert.match(sql, /sent_at=CASE WHEN calendar_reminders\\.planned_at<>excluded\\.planned_at THEN NULL ELSE calendar_reminders\\.sent_at END/);
  assert.doesNotMatch(sql, /calendar_reminders\\.remind_at<>excluded\\.remind_at/);
});

test("long calendar titles are clamped in day cells while full titles remain in day details", () => {
  const eventTitle = calendar.match(/\\.event-title\\{[^}]*\\}/g)?.at(-1) || "";
  assert.match(eventTitle, /-webkit-line-clamp:\\s*2/);
  assert.match(eventTitle, /overflow-wrap:\\s*anywhere/);
  assert.match(calendar, /\\.day-detail \\.item-title\\{[^}]*font-size:/);
});

test("notification contract documents a fixed reminder timestamp and retry behavior", () => {
  assert.match(docs, /fixed 9:00 AM/);
  assert.match(docs, /never moves it forward/);
  assert.match(worker, /UNIQUE\\(uid,dedupe_key\\)/);
  assert.match(worker, /INSERT OR IGNORE INTO user_notifications/);
});
