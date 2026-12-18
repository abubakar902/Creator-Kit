-- TrivexaAI 7-day account + browser-device trial system.
-- Run once against the production D1 database before deploying the matching Worker.
-- Existing account, invite, project and activity tables are not modified.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS trial_accounts (
  uid TEXT PRIMARY KEY NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  email TEXT NOT NULL DEFAULT '',
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  device_hash TEXT NOT NULL,
  signup_provider TEXT NOT NULL CHECK(signup_provider IN ('google.com','password')),
  created_at INTEGER NOT NULL,
  CHECK(expires_at = started_at + 604800)
);
CREATE INDEX IF NOT EXISTS idx_trial_accounts_expires
  ON trial_accounts(expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_accounts_device
  ON trial_accounts(device_hash);

CREATE TABLE IF NOT EXISTS trial_devices (
  device_hash TEXT PRIMARY KEY NOT NULL,
  browser TEXT NOT NULL DEFAULT 'Unknown',
  os TEXT NOT NULL DEFAULT 'Unknown',
  first_uid TEXT NOT NULL,
  first_email TEXT NOT NULL DEFAULT '',
  first_seen_at INTEGER NOT NULL,
  trial_used_at INTEGER,
  last_uid TEXT NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trial_devices_last_seen
  ON trial_devices(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_devices_trial_used
  ON trial_devices(trial_used_at DESC);

-- Pending email-signup proof is created immediately after Firebase account creation,
-- before the verification email flow signs the user out. It is consumed only after
-- a verified password-provider sign-in. Google signup uses the same server checks.
CREATE TABLE IF NOT EXISTS trial_signup_intents (
  uid TEXT PRIMARY KEY NOT NULL,
  device_hash TEXT NOT NULL,
  signup_provider TEXT NOT NULL CHECK(signup_provider IN ('google.com','password')),
  firebase_created_at INTEGER NOT NULL,
  intent_created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trial_signup_intents_expires
  ON trial_signup_intents(expires_at);

CREATE TABLE IF NOT EXISTS trial_events (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT,
  email TEXT NOT NULL DEFAULT '',
  device_hash TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trial_events_created
  ON trial_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_events_uid_created
  ON trial_events(uid,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_events_device_created
  ON trial_events(device_hash,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trial_events_type_created
  ON trial_events(event_type,created_at DESC);
