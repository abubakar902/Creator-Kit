-- Full Trial Management: one authoritative current access row plus permanent append-only events.
-- Run this SQL in the production D1 console BEFORE deploying the matching Worker.
-- Existing trial_accounts, trial_devices, trial_signup_intents and trial_events are preserved.

CREATE TABLE IF NOT EXISTS trial_access (
  uid TEXT PRIMARY KEY NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  access_id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL CHECK(source IN ('automatic','admin')),
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active','expired','cancelled')),
  device_hash TEXT NOT NULL DEFAULT '',
  signup_provider TEXT NOT NULL DEFAULT '',
  grant_admin_uid TEXT NOT NULL DEFAULT '',
  cancelled_by TEXT NOT NULL DEFAULT '',
  cancelled_at INTEGER,
  updated_at INTEGER NOT NULL,
  CHECK(expires_at = started_at + 604800)
);
CREATE INDEX IF NOT EXISTS idx_trial_access_status_expiry ON trial_access(status,expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_access_source_created ON trial_access(source,started_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_access_email_uid ON trial_access(uid);

CREATE TABLE IF NOT EXISTS trial_access_events (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  device_hash TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('automatic','admin')),
  actor_uid TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trial_access_events_created ON trial_access_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_access_events_uid_created ON trial_access_events(uid,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_access_events_type_created ON trial_access_events(event_type,created_at DESC);

-- Backfill every existing automatic trial without overwriting an existing access decision.
INSERT OR IGNORE INTO trial_access(uid,access_id,source,started_at,expires_at,status,device_hash,signup_provider,grant_admin_uid,cancelled_by,cancelled_at,updated_at)
SELECT uid,'legacy-auto-'||uid,'automatic',started_at,expires_at,
       CASE WHEN expires_at > CAST(strftime('%s','now') AS INTEGER) THEN 'active' ELSE 'expired' END,
       device_hash,signup_provider,'','',NULL,created_at
FROM trial_accounts;

INSERT OR IGNORE INTO trial_access_events(id,uid,email,device_hash,event_type,source,actor_uid,details_json,created_at)
SELECT 'legacy-event-'||uid,uid,email,device_hash,'legacy_trial_imported','automatic','',
       json_object('provider',signup_provider,'expiresAt',expires_at),created_at
FROM trial_accounts;
