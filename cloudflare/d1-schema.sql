-- Cloudflare D1 Schema for RS Timesheet & Daily Vehicle Log
-- Run in Cloudflare Dashboard -> D1 -> rimka-timesheet -> Console, or via CLI:
--   npx wrangler d1 execute rimka-timesheet --remote --file=cloudflare/d1-schema.sql

CREATE TABLE IF NOT EXISTS driver_sync_state (
  sync_key TEXT PRIMARY KEY,
  profile_json TEXT NOT NULL DEFAULT '{}',
  timesheets_json TEXT NOT NULL DEFAULT '[]',
  templates_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_driver_sync_updated_at
  ON driver_sync_state (updated_at);

CREATE TABLE IF NOT EXISTS driver_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  sync_key TEXT NOT NULL UNIQUE,
  recovery_hash TEXT,
  recovery_salt TEXT,
  failed_reset_count INTEGER NOT NULL DEFAULT 0,
  reset_locked_until TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_driver_users_email
  ON driver_users (email);

CREATE TABLE IF NOT EXISTS driver_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES driver_users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_driver_sessions_user_id
  ON driver_sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_driver_sessions_expires_at
  ON driver_sessions (expires_at);
