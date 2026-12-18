import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const migration=readFileSync(new URL("../auth/migrations/2026-12-18-trial-system.sql",import.meta.url),"utf8");

test("migration creates all permanent trial records",()=>{
 for(const table of ["trial_accounts","trial_devices","trial_signup_intents","trial_events"])assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS "+table));
 assert.ok(migration.includes("REFERENCES users(uid) ON DELETE RESTRICT"));
 assert.ok(migration.includes("device_hash TEXT PRIMARY KEY NOT NULL"));
 assert.ok(migration.includes("trial_used_at INTEGER"));
 assert.ok(migration.includes("event_type TEXT NOT NULL"));
});
test("trial duration and signup providers are constrained",()=>{
 assert.ok(migration.includes("CHECK(expires_at = started_at + 604800)"));
 assert.ok(migration.includes("CHECK(signup_provider IN ('google.com','password'))"));
});
test("migration is additive and preserves account and device history",()=>{
 for(const index of ["idx_trial_accounts_expires","idx_trial_accounts_device","idx_trial_devices_last_seen","idx_trial_devices_trial_used","idx_trial_signup_intents_expires","idx_trial_events_created","idx_trial_events_uid_created","idx_trial_events_device_created","idx_trial_events_type_created"])assert.ok(migration.includes("CREATE INDEX IF NOT EXISTS "+index));
 assert.doesNotMatch(migration,/DROP TABLE|DELETE FROM|UPDATE trial_accounts SET expires_at/);
});
