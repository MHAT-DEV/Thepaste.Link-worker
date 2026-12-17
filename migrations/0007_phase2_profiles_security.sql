-- 0007_phase2_profiles_security.sql
-- Phase 2 additive schema. Nothing is dropped, renamed, or rewritten:
-- * Account avatars: nullable `users.avatar_key` (R2 object key, never a URL).
-- * Password protection: nullable password hashes + monotonic
--   `password_version` on short links, pastes, member Bio pages and guest Bio
--   pages. Bumping the version revokes every outstanding access grant.
-- * `access_grants`: only SHA-256 hashes of opaque grant tokens are stored.
-- * `bio_avatar_daily_updates`: one row per Bio page scope per Asia/Bangkok
--   calendar day, used to enforce the custom avatar update limit.
-- * `member_bio_pages` / `member_bio_links`: the Phase 2 multi-profile tables.
--   Existing `bio_pages` / `bio_links` rows are copied with their original IDs
--   and left untouched in the legacy tables (expand-only migration; a later
--   phase may contract them after the compatibility window).
-- * A DB trigger enforces the five-page member limit under concurrency.
-- * Sets `app_meta.schema_version = '7'`.

-- ---------------------------------------------------------------------------
-- Account avatar
-- ---------------------------------------------------------------------------

ALTER TABLE users ADD COLUMN avatar_key TEXT;

-- ---------------------------------------------------------------------------
-- Password protection columns
-- ---------------------------------------------------------------------------

ALTER TABLE short_links ADD COLUMN password_hash TEXT;
ALTER TABLE short_links ADD COLUMN password_version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE pastes ADD COLUMN password_hash TEXT;
ALTER TABLE pastes ADD COLUMN password_version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE guest_bio_pages ADD COLUMN password_hash TEXT;
ALTER TABLE guest_bio_pages ADD COLUMN password_version INTEGER NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- Access grants (30 minutes per item, scoped to exactly one item)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS access_grants (
	id TEXT PRIMARY KEY NOT NULL,
	item_type TEXT NOT NULL CHECK (
		item_type IN ('short_link', 'paste', 'member_bio_page', 'guest_bio_page')
	),
	item_id TEXT NOT NULL,
	grant_hash TEXT NOT NULL UNIQUE CHECK (
		length(grant_hash) = 64 AND grant_hash NOT GLOB '*[^0-9a-f]*'
	),
	password_version INTEGER NOT NULL CHECK (password_version >= 0),
	created_at TEXT NOT NULL,
	expires_at TEXT NOT NULL,
	revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_access_grants_item
	ON access_grants (item_type, item_id);
CREATE INDEX IF NOT EXISTS idx_access_grants_expires_at
	ON access_grants (expires_at);
CREATE INDEX IF NOT EXISTS idx_access_grants_revoked_at
	ON access_grants (revoked_at);

-- ---------------------------------------------------------------------------
-- Custom Bio avatar daily update tracking (Asia/Bangkok calendar day)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bio_avatar_daily_updates (
	page_scope TEXT NOT NULL,
	day_key TEXT NOT NULL CHECK (length(day_key) = 10),
	updated_at TEXT NOT NULL,
	PRIMARY KEY (page_scope, day_key)
);

CREATE INDEX IF NOT EXISTS idx_bio_avatar_daily_updates_day
	ON bio_avatar_daily_updates (day_key);

-- ---------------------------------------------------------------------------
-- Multi-profile member Bio pages (expand-only successor tables)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS member_bio_pages (
	id TEXT PRIMARY KEY NOT NULL,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	username TEXT NOT NULL,
	title TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	avatar_key TEXT,
	avatar_mode TEXT NOT NULL DEFAULT 'custom' CHECK (avatar_mode IN ('account', 'custom')),
	theme TEXT NOT NULL DEFAULT 'minimal' CHECK (length(theme) BETWEEN 1 AND 32),
	background TEXT NOT NULL DEFAULT '#fbf6ea' CHECK (
		length(background) = 7 AND
		background GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'
	),
	text_color TEXT NOT NULL DEFAULT '#13241d' CHECK (
		length(text_color) = 7 AND
		text_color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'
	),
	accent_color TEXT NOT NULL DEFAULT '#b3265a' CHECK (
		length(accent_color) = 7 AND
		accent_color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'
	),
	is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
	password_hash TEXT,
	password_version INTEGER NOT NULL DEFAULT 0 CHECK (password_version >= 0),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CONSTRAINT member_bio_pages_username_unique UNIQUE (username),
	CONSTRAINT member_bio_pages_username_length CHECK (length(username) BETWEEN 3 AND 24),
	CONSTRAINT member_bio_pages_title_length CHECK (length(title) BETWEEN 1 AND 80),
	CONSTRAINT member_bio_pages_description_length CHECK (length(description) <= 280)
);

CREATE INDEX IF NOT EXISTS idx_member_bio_pages_user
	ON member_bio_pages (user_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_member_bio_pages_published
	ON member_bio_pages (is_published);
CREATE INDEX IF NOT EXISTS idx_member_bio_pages_updated_at
	ON member_bio_pages (updated_at);

CREATE TABLE IF NOT EXISTS member_bio_links (
	id TEXT PRIMARY KEY NOT NULL,
	bio_page_id TEXT NOT NULL REFERENCES member_bio_pages (id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	destination_url TEXT NOT NULL,
	icon TEXT NOT NULL DEFAULT 'link' CHECK (length(icon) BETWEEN 1 AND 32),
	sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
	is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CONSTRAINT member_bio_links_title_length CHECK (length(title) BETWEEN 1 AND 80),
	CONSTRAINT member_bio_links_destination_length CHECK (length(destination_url) BETWEEN 1 AND 2048)
);

CREATE INDEX IF NOT EXISTS idx_member_bio_links_page_order
	ON member_bio_links (bio_page_id, sort_order, created_at, id);
CREATE INDEX IF NOT EXISTS idx_member_bio_links_page_active
	ON member_bio_links (bio_page_id, is_active, sort_order);

-- Preserve every existing member page and link with its original ID and data.
INSERT INTO member_bio_pages (
	id, user_id, username, title, description, avatar_key, avatar_mode, theme,
	background, text_color, accent_color, is_published, created_at, updated_at
)
SELECT
	p.id,
	p.user_id,
	COALESCE(p.username, u.username),
	p.title,
	p.description,
	p.avatar_key,
	CASE WHEN p.avatar_key IS NULL THEN 'account' ELSE 'custom' END,
	p.theme,
	p.background,
	p.text_color,
	p.accent_color,
	p.is_published,
	p.created_at,
	p.updated_at
FROM bio_pages p
JOIN users u ON u.id = p.user_id;

INSERT INTO member_bio_links (
	id, bio_page_id, title, destination_url, icon, sort_order, is_active,
	created_at, updated_at
)
SELECT
	id, bio_page_id, title, destination_url, icon, sort_order, is_active,
	created_at, updated_at
FROM bio_links;

-- Fail the migration (and roll back) instead of silently losing rows.
CREATE TABLE _migration_0007_verify (ok INTEGER NOT NULL CHECK (ok = 1));
INSERT INTO _migration_0007_verify (ok)
SELECT CASE WHEN
	(SELECT COUNT(*) FROM bio_pages) = (SELECT COUNT(*) FROM member_bio_pages)
	AND (SELECT COUNT(*) FROM bio_links) = (SELECT COUNT(*) FROM member_bio_links)
	AND NOT EXISTS (
		SELECT 1 FROM bio_pages p
		LEFT JOIN member_bio_pages m ON m.id = p.id
		WHERE m.id IS NULL
	)
	AND NOT EXISTS (
		SELECT 1 FROM bio_links l
		LEFT JOIN member_bio_links m ON m.id = l.id
		WHERE m.id IS NULL
	)
THEN 1 ELSE 0 END;
DROP TABLE _migration_0007_verify;

-- Hard member page cap, enforced by SQLite itself so concurrent requests
-- cannot exceed it. The application maps the ABORT message to a structured
-- API error.
CREATE TRIGGER IF NOT EXISTS trg_member_bio_pages_limit
BEFORE INSERT ON member_bio_pages
WHEN (SELECT COUNT(*) FROM member_bio_pages WHERE user_id = NEW.user_id) >= 5
BEGIN
	SELECT RAISE(ABORT, 'bio_page_limit_reached');
END;

-- Username reservations reuse the Phase 1 global registry. Existing rows keep
-- the same page IDs, so their `bio_page` reservations remain valid.
CREATE TRIGGER IF NOT EXISTS trg_member_bio_pages_username_taken
BEFORE INSERT ON member_bio_pages
WHEN EXISTS (
	SELECT 1 FROM bio_username_reservations r
	WHERE r.username = NEW.username
	  AND NOT (r.owner_type = 'account' AND r.owner_id = NEW.user_id)
	  AND NOT (r.owner_type = 'guest_bio_page' AND r.owner_id = NEW.id)
	  AND NOT (r.owner_type = 'bio_page' AND r.owner_id = NEW.id)
)
BEGIN
	SELECT RAISE(ABORT, 'bio_username_taken');
END;

CREATE TRIGGER IF NOT EXISTS trg_member_bio_pages_username_update_taken
BEFORE UPDATE OF username ON member_bio_pages
WHEN OLD.username IS NOT NEW.username AND EXISTS (
	SELECT 1 FROM bio_username_reservations r
	WHERE r.username = NEW.username
	  AND NOT (r.owner_type = 'account' AND r.owner_id = NEW.user_id)
	  AND NOT (r.owner_type = 'bio_page' AND r.owner_id = NEW.id)
)
BEGIN
	SELECT RAISE(ABORT, 'bio_username_taken');
END;

CREATE TRIGGER IF NOT EXISTS trg_member_bio_pages_username_reservation
AFTER INSERT ON member_bio_pages
WHEN NEW.username IS NOT NULL
BEGIN
	INSERT INTO bio_username_reservations (username, owner_type, owner_id, created_at)
	SELECT NEW.username, 'bio_page', NEW.id, NEW.created_at
	WHERE NOT EXISTS (
		SELECT 1 FROM bio_username_reservations
		WHERE username = NEW.username
	);
END;

CREATE TRIGGER IF NOT EXISTS trg_member_bio_pages_username_update
AFTER UPDATE OF username ON member_bio_pages
WHEN OLD.username IS NOT NEW.username
BEGIN
	DELETE FROM bio_username_reservations
	WHERE username = OLD.username AND owner_type = 'bio_page' AND owner_id = OLD.id;
	INSERT INTO bio_username_reservations (username, owner_type, owner_id, created_at)
	SELECT NEW.username, 'bio_page', NEW.id, NEW.updated_at
	WHERE NOT EXISTS (
		SELECT 1 FROM bio_username_reservations
		WHERE username = NEW.username
	);
END;

CREATE TRIGGER IF NOT EXISTS trg_member_bio_pages_username_release
AFTER DELETE ON member_bio_pages
BEGIN
	DELETE FROM bio_username_reservations
	WHERE username = OLD.username AND owner_type = 'bio_page' AND owner_id = OLD.id;
END;

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '7')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
