-- Droply Pro v2.0 SQLite Migration
-- Menambahkan arsitektur relational lengkap: Workspaces, Smart Mention Vault,
-- Hashtag Rotation Pools, Copy Templates Pro, Campaigns, Media Assets,
-- Upload Checkpointing, Post-Publish First Comment, Upload Logs, App Settings, dan License State.
-- PENTING: Token OAuth dan BYOK AI API Key TIDAK BOLEH disimpan plaintext di SQLite.
-- Simpan hanya referensi OS Keychain/Stronghold (`token_keychain_ref`, `ai_provider_keychain_ref`).

PRAGMA foreign_keys = ON;

-- 1. Workspaces (folder klien / brand untuk agensi)
CREATE TABLE IF NOT EXISTS workspaces (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  color_hex          TEXT NOT NULL DEFAULT '#7C3AED',
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

INSERT OR IGNORE INTO workspaces (id, name, description, color_hex, created_at, updated_at)
VALUES ('ws_default', 'Personal Brand', 'Workspace bawaan Droply', '#7C3AED', 0, 0);

-- 2. Extend accounts untuk multi-workspace & capability flags
-- SQLite cannot ADD COLUMN with both REFERENCES and a non-NULL default to a populated table.
ALTER TABLE accounts ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL;
UPDATE accounts SET workspace_id = 'ws_default' WHERE workspace_id IS NULL;
ALTER TABLE accounts ADD COLUMN account_type TEXT NOT NULL DEFAULT 'creator' CHECK (account_type IN ('business', 'creator', 'personal', 'channel'));
ALTER TABLE accounts ADD COLUMN capability_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(capability_json));

-- 3. Smart Mention Directory (Alias Lintas Platform)
CREATE TABLE IF NOT EXISTS mention_contacts (
  id                 TEXT PRIMARY KEY,
  alias              TEXT NOT NULL UNIQUE,
  display_name       TEXT NOT NULL,
  category           TEXT NOT NULL DEFAULT 'Umum',
  notes              TEXT NOT NULL DEFAULT '',
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

-- 4. Mention Handles per platform (disimpan tanpa karakter '@' di depan)
CREATE TABLE IF NOT EXISTS mention_handles (
  id                 TEXT PRIMARY KEY,
  contact_id         TEXT NOT NULL REFERENCES mention_contacts(id) ON DELETE CASCADE,
  platform           TEXT NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  handle_without_at  TEXT NOT NULL,
  verified_note      TEXT,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  UNIQUE (contact_id, platform)
);

-- 5. Hashtag Rotation Pools & Items
CREATE TABLE IF NOT EXISTS hashtag_pools (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  niche              TEXT NOT NULL DEFAULT 'Umum',
  pick_count         INTEGER NOT NULL DEFAULT 5 CHECK (pick_count >= 1 AND pick_count <= 30),
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS hashtag_items (
  id                 TEXT PRIMARY KEY,
  pool_id            TEXT NOT NULL REFERENCES hashtag_pools(id) ON DELETE CASCADE,
  tag                TEXT NOT NULL,
  created_at         INTEGER NOT NULL,
  UNIQUE (pool_id, tag)
);

-- 6. Copy Templates Pro (mendukung variabel, nested Spintax, dan default first comment)
CREATE TABLE IF NOT EXISTS copy_templates (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  category              TEXT NOT NULL DEFAULT 'Umum',
  platform_scope        TEXT NOT NULL DEFAULT 'all' CHECK (platform_scope IN ('all', 'instagram', 'tiktok', 'youtube')),
  body_template         TEXT NOT NULL DEFAULT '',
  default_first_comment TEXT NOT NULL DEFAULT '',
  variables_json        TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(variables_json)),
  hashtags_json         TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(hashtags_json)),
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL
);

-- 7. Campaigns (grouping batch multi-video)
CREATE TABLE IF NOT EXISTS campaigns (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL DEFAULT 'ws_default' REFERENCES workspaces(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  notes              TEXT NOT NULL DEFAULT '',
  scheduled_at       INTEGER,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

-- 8. Media Assets lokal dengan SHA-256 checksum & metadata FFmpeg/probe
CREATE TABLE IF NOT EXISTS media_assets (
  id                 TEXT PRIMARY KEY,
  file_path          TEXT NOT NULL,
  file_name          TEXT NOT NULL DEFAULT '',
  sha256_hash        TEXT,
  width              INTEGER CHECK (width > 0),
  height             INTEGER CHECK (height > 0),
  duration_sec       REAL CHECK (duration_sec > 0),
  file_size_bytes    INTEGER CHECK (file_size_bytes > 0),
  mime_type          TEXT,
  codec              TEXT,
  fps                REAL,
  cover_frame_path   TEXT,
  cover_offset_ms    INTEGER NOT NULL DEFAULT 0,
  created_at         INTEGER NOT NULL
);

-- 9. Extend posts untuk campaign, media asset, copy strategy, dan jadwal
ALTER TABLE posts ADD COLUMN campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN media_asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN copy_strategy TEXT NOT NULL DEFAULT 'shared' CHECK (copy_strategy IN ('shared', 'per_platform', 'per_account', 'template_spin'));
ALTER TABLE posts ADD COLUMN scheduled_at INTEGER;
ALTER TABLE posts ADD COLUMN overall_status TEXT NOT NULL DEFAULT 'draft' CHECK (overall_status IN ('draft', 'queued', 'running', 'partial_failed', 'completed', 'cancelled'));

-- 10. Extend post_targets untuk 3-tier override, spintax seed, similarity, first comment, checkpoint byte
ALTER TABLE post_targets ADD COLUMN override_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (override_mode IN ('inherit', 'custom', 'template_spin', 'ai_variant'));
ALTER TABLE post_targets ADD COLUMN resolved_title TEXT NOT NULL DEFAULT '';
ALTER TABLE post_targets ADD COLUMN resolved_caption TEXT NOT NULL DEFAULT '';
ALTER TABLE post_targets ADD COLUMN spintax_seed TEXT NOT NULL DEFAULT '';
ALTER TABLE post_targets ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json));
ALTER TABLE post_targets ADD COLUMN first_comment_text TEXT NOT NULL DEFAULT '';
ALTER TABLE post_targets ADD COLUMN first_comment_status TEXT NOT NULL DEFAULT 'none' CHECK (first_comment_status IN ('none', 'pending', 'scheduled', 'posted', 'failed', 'manual_required', 'skipped'));
ALTER TABLE post_targets ADD COLUMN publish_mode TEXT NOT NULL DEFAULT 'DIRECT_POST' CHECK (publish_mode IN ('DIRECT_POST', 'INBOX_DRAFT', 'DRY_RUN'));
ALTER TABLE post_targets ADD COLUMN upload_session_url TEXT;
ALTER TABLE post_targets ADD COLUMN bytes_uploaded INTEGER NOT NULL DEFAULT 0 CHECK (bytes_uploaded >= 0);
ALTER TABLE post_targets ADD COLUMN total_bytes INTEGER NOT NULL DEFAULT 0 CHECK (total_bytes >= 0);
ALTER TABLE post_targets ADD COLUMN remote_media_id TEXT;
ALTER TABLE post_targets ADD COLUMN remote_post_url TEXT;
ALTER TABLE post_targets ADD COLUMN similarity_score REAL NOT NULL DEFAULT 0 CHECK (similarity_score >= 0 AND similarity_score <= 100);
ALTER TABLE post_targets ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0);
ALTER TABLE post_targets ADD COLUMN published_at INTEGER;

-- 11. Upload Logs teknis per target
CREATE TABLE IF NOT EXISTS upload_logs (
  id                 TEXT PRIMARY KEY,
  post_target_id     TEXT NOT NULL REFERENCES post_targets(id) ON DELETE CASCADE,
  level              TEXT NOT NULL CHECK (level IN ('info', 'warn', 'error', 'debug')),
  step               TEXT NOT NULL,
  message            TEXT NOT NULL,
  created_at         INTEGER NOT NULL
);

-- 12. App Settings & License State (hanya referensi keychain untuk AI key)
CREATE TABLE IF NOT EXISTS app_settings (
  key                TEXT PRIMARY KEY,
  value_json         TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS license_state (
  id                        INTEGER PRIMARY KEY CHECK (id = 1),
  device_id                 TEXT NOT NULL,
  license_key_hash          TEXT NOT NULL DEFAULT '',
  masked_key                TEXT NOT NULL DEFAULT '',
  plan_tier                 TEXT NOT NULL DEFAULT 'Droply Pro Lifetime',
  max_devices               INTEGER NOT NULL DEFAULT 2,
  active_devices            INTEGER NOT NULL DEFAULT 1,
  offline_grace_until       INTEGER,
  ai_provider_keychain_ref  TEXT,
  ai_provider_name          TEXT CHECK (ai_provider_name IS NULL OR ai_provider_name IN ('classai', 'openai', 'gemini')),
  updated_at                INTEGER NOT NULL
);

-- Index performa & query queue
CREATE INDEX IF NOT EXISTS idx_accounts_workspace ON accounts(workspace_id, platform);
CREATE INDEX IF NOT EXISTS idx_mention_handles_contact ON mention_handles(contact_id);
CREATE INDEX IF NOT EXISTS idx_hashtag_items_pool ON hashtag_items(pool_id);
CREATE INDEX IF NOT EXISTS idx_posts_campaign ON posts(campaign_id);
CREATE INDEX IF NOT EXISTS idx_targets_publish_mode ON post_targets(publish_mode, status);
CREATE INDEX IF NOT EXISTS idx_upload_logs_target ON upload_logs(post_target_id, created_at DESC);
