PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 uid TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT NOT NULL DEFAULT '',
 photo_url TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user' CHECK(role IN('user','admin')),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','suspended','banned')),
 advanced_access TEXT NOT NULL DEFAULT 'pending' CHECK(advanced_access IN('pending','approved','revoked')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
CREATE INDEX IF NOT EXISTS idx_users_advanced_access ON users(advanced_access);
CREATE TABLE IF NOT EXISTS invite_codes (
 id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE,
 access_level TEXT NOT NULL DEFAULT 'advanced' CHECK(access_level='advanced'),
 created_by TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 max_uses INTEGER NOT NULL DEFAULT 1 CHECK(max_uses BETWEEN 1 AND 100),
 uses INTEGER NOT NULL DEFAULT 0 CHECK(uses>=0),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','revoked'))
);
CREATE INDEX IF NOT EXISTS idx_invite_codes_status ON invite_codes(status,expires_at);
CREATE TABLE IF NOT EXISTS admin_audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, actor_uid TEXT NOT NULL, target_uid TEXT,
 action TEXT NOT NULL, details_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at);

-- Minimal per-user analytics: successful tool action names and timestamps only.
-- Never store prompts, generated content, media, tokens, or uploaded file details.
CREATE TABLE IF NOT EXISTS user_activity (
 id TEXT PRIMARY KEY,
 uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 action TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_activity_uid_created
 ON user_activity(uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_activity_uid_action_created
 ON user_activity(uid, action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_activity_created_at ON user_activity(created_at);

-- Presence sessions use a random per-tab session ID; only tool labels and timestamps are stored.
CREATE TABLE IF NOT EXISTS activity_sessions (
 session_id TEXT PRIMARY KEY NOT NULL,
 uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 tool_id TEXT NOT NULL,
 started_at INTEGER NOT NULL,
 last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_sessions_last_seen
 ON activity_sessions(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_sessions_uid_last_seen
 ON activity_sessions(uid,last_seen_at DESC);

-- Minimal rejected tool request analytics. Store only account/action/status/time;
-- never store prompts, generated output, uploaded media, or IP addresses.
CREATE TABLE IF NOT EXISTS tool_usage_rejections (
 id TEXT PRIMARY KEY NOT NULL,
 uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 action TEXT NOT NULL,
 status_code INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tool_usage_rejections_created
 ON tool_usage_rejections(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tool_usage_rejections_uid_created
 ON tool_usage_rejections(uid,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tool_usage_rejections_action_created
 ON tool_usage_rejections(action,created_at DESC);

-- D1-only cloud project sync. manifest_key stores the JSON project manifest
-- (the legacy column name is retained for compatibility). Original media stays local.
CREATE TABLE IF NOT EXISTS cloud_projects (
 id TEXT PRIMARY KEY NOT NULL,
 uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 tool TEXT NOT NULL CHECK(tool IN ('photo-editor','video-studio','shorts-maker')),
 name TEXT NOT NULL,
 manifest_key TEXT NOT NULL,
 size_bytes INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cloud_projects_uid_updated
 ON cloud_projects(uid,updated_at DESC);

-- Per-user in-app notifications. The Worker also creates this schema lazily for existing D1 databases.
CREATE TABLE IF NOT EXISTS user_notifications (
 id TEXT PRIMARY KEY NOT NULL,
 uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 category TEXT NOT NULL CHECK(category IN ('account','support','cloud','tools','calendar')),
 title TEXT NOT NULL,
 body TEXT NOT NULL DEFAULT '',
 href TEXT NOT NULL DEFAULT '',
 dedupe_key TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 read_at INTEGER,
 UNIQUE(uid,dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_user_notifications_uid_created
 ON user_notifications(uid,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_notifications_uid_unread
 ON user_notifications(uid,read_at,created_at DESC);
CREATE TABLE IF NOT EXISTS cloud_project_assets (
 uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
 project_id TEXT NOT NULL REFERENCES cloud_projects(id) ON DELETE CASCADE,
 asset_id TEXT NOT NULL,
 total_chunks INTEGER NOT NULL,
 size_bytes INTEGER NOT NULL,
 mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(uid,project_id,asset_id)
);
CREATE INDEX IF NOT EXISTS idx_cloud_project_assets_project
 ON cloud_project_assets(uid,project_id);
