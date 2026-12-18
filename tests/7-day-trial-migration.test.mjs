import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../auth/migrations/2026-12-18-trial-system.sql", import.meta.url), "utf8");

test("trial migration creates permanent account, device, intent and event records", () => {
  for (const table of ["trial_accounts", "trial_devices", "trial_signup_intents", "trial_events"]) {
    assert.match(migration, new RegExp("CREATE TABLE IF NOT EXISTS " + table + "\\b"));
  }
  assert.match(migration, /uid TEXT PRIMARY KEY NOT NULL REFERENCES users\\(uid\\) ON DELETE RESTRICT/);
  assert.match(migration, /device_hash TEXT PRIMARY KEY NOT NULL/);
  assert.match(migration, /trial_used_at INTEGER/);
  assert.match(migration, /event_type TEXT NOT NULL/);
});

test("trial duration is fixed to exactly 168 hours and only supported providers are accepted", () => {
  assert.match(migration, /CHECK\\(expires_at = started_at \\+ 604800\\)/);
  assert.match(migration, /CHECK\\(signup_provider IN \\('google\\.com','password'\\)\\)/);
  assert.match(migration, /CHECK\\(signup_provider IN \\('google\\.com','password'\\)\\)/);
});

test("migration preserves history and adds lookup indexes without reset controls", () => {
  for (const index of [
    "idx_trial_accounts_expires", "idx_trial_accounts_device",
    "idx_trial_devices_last_seen", "idx_trial_devices_trial_used",
    "idx_trial_signup_intents_expires", "idx_trial_events_created",
    "idx_trial_events_uid_created", "idx_trial_events_device_created",
    "idx_trial_events_type_created"
  ]) assert.match(migration, new RegExp("CREATE INDEX IF NOT EXISTS " + index + "\\b"));
  assert.doesNotMatch(migration, /DROP TABLE|DELETE FROM|UPDATE trial_accounts SET expires_at/);
});
