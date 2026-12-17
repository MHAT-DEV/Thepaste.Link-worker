-- 0003_short_links.sql
-- Phase 3 URL shortener tables. Additive only: existing tables are not
-- dropped, renamed, or rewritten. Guest ownership is stored as a SHA-256 hash
-- of the random guest cookie token; raw guest tokens are never persisted.

CREATE TABLE IF NOT EXISTS short_links (
	id TEXT PRIMARY KEY NOT NULL,
	code TEXT NOT NULL,
	original_url TEXT NOT NULL,
	owner_type TEXT NOT NULL CHECK (owner_type IN ('guest', 'member')),
	owner_user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	guest_key_hash TEXT,
	status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	expires_at TEXT,
	click_count INTEGER NOT NULL DEFAULT 0 CHECK (click_count >= 0),
	CONSTRAINT short_links_code_unique UNIQUE (code),
	CONSTRAINT short_links_owner_check CHECK (
		(owner_type = 'member' AND owner_user_id IS NOT NULL AND guest_key_hash IS NULL) OR
		(owner_type = 'guest' AND owner_user_id IS NULL AND guest_key_hash IS NOT NULL)
	)
);

CREATE INDEX IF NOT EXISTS idx_short_links_owner_user ON short_links (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_short_links_owner_guest ON short_links (guest_key_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_short_links_expires_at ON short_links (expires_at);

CREATE TABLE IF NOT EXISTS daily_link_quotas (
	quota_key TEXT NOT NULL,
	quota_date TEXT NOT NULL,
	account_type TEXT NOT NULL CHECK (account_type IN ('guest', 'member')),
	used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
	updated_at TEXT NOT NULL,
	last_token TEXT,
	PRIMARY KEY (quota_key, quota_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_link_quotas_date ON daily_link_quotas (quota_date);

CREATE TABLE IF NOT EXISTS user_preferences (
	user_id TEXT PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	language TEXT NOT NULL CHECK (language IN ('en', 'th')),
	updated_at TEXT NOT NULL
);

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '3')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
