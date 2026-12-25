-- Droply Desktop SQLite Schema v1
-- Semua timestamp disimpan dalam Unix milliseconds.
-- Token OAuth TIDAK boleh disimpan plaintext di SQLite (simpan referensi OS Keychain di credential_ref).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS accounts (
  id                 TEXT PRIMARY KEY,
  platform           TEXT NOT NULL
                     CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  provider_user_id   TEXT NOT NULL,
  display_name       TEXT NOT NULL,
  handle             TEXT NOT NULL DEFAULT '',
  avatar_url         TEXT,
  status             TEXT NOT NULL DEFAULT 'connected'
                     CHECK (status IN ('connected', 'reauth_required', 'disconnected')),
  scopes_json        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(scopes_json)),
  credential_ref     TEXT,
  token_expires_at   INTEGER,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  UNIQUE (platform, provider_user_id)
);

CREATE TABLE IF NOT EXISTS posts (
  id                 TEXT PRIMARY KEY,
  title              TEXT,
  video_path         TEXT NOT NULL,
  video_file_name    TEXT NOT NULL DEFAULT '',
  video_size_bytes   INTEGER CHECK (video_size_bytes > 0),
  video_fingerprint  TEXT,
  width              INTEGER CHECK (width > 0),
  height             INTEGER CHECK (height > 0),
  duration_ms        INTEGER CHECK (duration_ms > 0),
  mime_type          TEXT,
  thumbnail_data_url TEXT,
  caption_mode       TEXT NOT NULL DEFAULT 'shared'
                     CHECK (caption_mode IN ('shared', 'per_platform')),
  master_caption     TEXT NOT NULL DEFAULT '',
  validation_json    TEXT CHECK (validation_json IS NULL OR json_valid(validation_json)),
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS post_targets (
  id                 TEXT PRIMARY KEY,
  post_id            TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  account_id         TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  platform           TEXT NOT NULL
                     CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  caption_snapshot   TEXT NOT NULL DEFAULT '',
  settings_json      TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),
  status             TEXT NOT NULL DEFAULT 'draft'
                     CHECK (status IN (
                       'draft', 'queued', 'uploading', 'processing',
                       'succeeded', 'failed', 'cancelled'
                     )),
  progress           INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  attempts           INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_retry_at      INTEGER,
  remote_id          TEXT,
  remote_status      TEXT,
  last_error_code    TEXT,
  last_error_message TEXT,
  started_at         INTEGER,
  completed_at       INTEGER,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  UNIQUE (post_id, account_id)
);

CREATE TABLE IF NOT EXISTS templates (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  caption            TEXT NOT NULL DEFAULT '',
  hashtags_json      TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(hashtags_json)),
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS license (
  id                 INTEGER PRIMARY KEY CHECK (id = 1),
  license_ref        TEXT NOT NULL,
  masked_key         TEXT NOT NULL DEFAULT '',
  device_id          TEXT NOT NULL,
  device_name        TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL CHECK (status IN ('active', 'expired', 'revoked')),
  plan               TEXT NOT NULL DEFAULT 'Droply Lifetime Creator',
  max_devices        INTEGER NOT NULL DEFAULT 2,
  active_devices     INTEGER NOT NULL DEFAULT 1,
  lease_expires_at   INTEGER,
  last_verified_at   INTEGER,
  updated_at         INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_targets_queue
  ON post_targets(status, next_retry_at, created_at);
CREATE INDEX IF NOT EXISTS idx_targets_post
  ON post_targets(post_id);
CREATE INDEX IF NOT EXISTS idx_targets_account_history
  ON post_targets(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_updated
  ON posts(updated_at DESC);
