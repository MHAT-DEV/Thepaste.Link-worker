-- 0005_pastes.sql
-- Phase 5 Pastebin table. Additive only: existing tables and migrations are
-- untouched. Guest ownership stores only the SHA-256 hash of the existing
-- guest cookie token; raw guest tokens are never persisted. Paste content is
-- stored in D1 as UTF-8 text with application-level byte limits (32 KiB guest,
-- 256 KiB member); owner and expiration indexes keep management lists and
-- lazy expiration checks bounded.

CREATE TABLE IF NOT EXISTS pastes (
	id TEXT PRIMARY KEY NOT NULL,
	owner_type TEXT NOT NULL CHECK (owner_type IN ('guest', 'member')),
	owner_user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	guest_key_hash TEXT,
	title TEXT NOT NULL DEFAULT '',
	content TEXT NOT NULL,
	content_type TEXT NOT NULL CHECK (content_type IN ('plain', 'code', 'markdown')),
	syntax_language TEXT NOT NULL DEFAULT 'plaintext',
	visibility TEXT NOT NULL CHECK (visibility IN ('public', 'unlisted', 'private')),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	expires_at TEXT,
	CONSTRAINT pastes_id_format CHECK (length(id) BETWEEN 8 AND 64),
	CONSTRAINT pastes_title_length CHECK (length(title) <= 120),
	CONSTRAINT pastes_content_nonempty CHECK (length(content) >= 1),
	CONSTRAINT pastes_syntax_language_length CHECK (length(syntax_language) BETWEEN 1 AND 32),
	CONSTRAINT pastes_owner_check CHECK (
		(owner_type = 'member' AND owner_user_id IS NOT NULL AND guest_key_hash IS NULL) OR
		(owner_type = 'guest' AND owner_user_id IS NULL AND guest_key_hash IS NOT NULL)
	),
	CONSTRAINT pastes_guest_key_hash_format CHECK (
		guest_key_hash IS NULL OR (length(guest_key_hash) = 64 AND guest_key_hash NOT GLOB '*[^0-9a-f]*')
	),
	CONSTRAINT pastes_private_member_only CHECK (
		visibility != 'private' OR owner_type = 'member'
	)
);

CREATE INDEX IF NOT EXISTS idx_pastes_owner_user ON pastes (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pastes_owner_guest ON pastes (guest_key_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pastes_expires_at ON pastes (expires_at);

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '5')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
