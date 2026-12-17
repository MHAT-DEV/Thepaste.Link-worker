-- 0006_bio_guest_claim.sql
-- Phase 1 Link-in-Bio completion. Additive only: existing tables, columns,
-- triggers, indexes, and earlier migrations are untouched.
--
-- * Adds a nullable `username` column to the existing member `bio_pages`
--   table, backfills it from `users.username`, and enforces uniqueness with a
--   partial unique index.
-- * Adds separate guest Bio tables keyed only by the SHA-256 hash of the
--   existing `__Host-thepaste_guest` cookie token. Raw guest tokens are never
--   persisted.
-- * Adds a global username reservation table so account usernames and Bio
--   page usernames (member, guest, claimed) cannot collide, including races.
-- * Sets `app_meta.schema_version = '6'`.

ALTER TABLE bio_pages ADD COLUMN username TEXT;

UPDATE bio_pages
SET username = (
	SELECT u.username
	FROM users u
	WHERE u.id = bio_pages.user_id
)
WHERE username IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bio_pages_username_unique
	ON bio_pages (username)
	WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS bio_username_reservations (
	username TEXT PRIMARY KEY NOT NULL,
	owner_type TEXT NOT NULL CHECK (owner_type IN ('account', 'bio_page', 'guest_bio_page')),
	owner_id TEXT NOT NULL,
	created_at TEXT NOT NULL,
	CONSTRAINT bio_username_reservations_username_length CHECK (length(username) BETWEEN 3 AND 24),
	CONSTRAINT bio_username_reservations_owner_id_length CHECK (length(owner_id) BETWEEN 1 AND 128)
);

CREATE INDEX IF NOT EXISTS idx_bio_username_reservations_owner
	ON bio_username_reservations (owner_type, owner_id);

INSERT OR IGNORE INTO bio_username_reservations (username, owner_type, owner_id, created_at)
SELECT username, 'account', id, created_at
FROM users;

-- Preserve any existing member bio page username that might not match an
-- account row (defensive; normally covered by the account backfill above).
INSERT OR IGNORE INTO bio_username_reservations (username, owner_type, owner_id, created_at)
SELECT username, 'bio_page', id, created_at
FROM bio_pages
WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS guest_bio_pages (
	id TEXT PRIMARY KEY NOT NULL,
	guest_key_hash TEXT NOT NULL,
	username TEXT NOT NULL,
	title TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	avatar_key TEXT,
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
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CONSTRAINT guest_bio_pages_guest_key_hash_unique UNIQUE (guest_key_hash),
	CONSTRAINT guest_bio_pages_username_unique UNIQUE (username),
	CONSTRAINT guest_bio_pages_guest_key_hash_format CHECK (
		length(guest_key_hash) = 64 AND guest_key_hash NOT GLOB '*[^0-9a-f]*'
	),
	CONSTRAINT guest_bio_pages_username_length CHECK (length(username) BETWEEN 3 AND 24),
	CONSTRAINT guest_bio_pages_title_length CHECK (length(title) BETWEEN 1 AND 80),
	CONSTRAINT guest_bio_pages_description_length CHECK (length(description) <= 280)
);

CREATE INDEX IF NOT EXISTS idx_guest_bio_pages_published ON guest_bio_pages (is_published);
CREATE INDEX IF NOT EXISTS idx_guest_bio_pages_updated_at ON guest_bio_pages (updated_at);

CREATE TABLE IF NOT EXISTS guest_bio_links (
	id TEXT PRIMARY KEY NOT NULL,
	guest_bio_page_id TEXT NOT NULL REFERENCES guest_bio_pages (id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	destination_url TEXT NOT NULL,
	icon TEXT NOT NULL DEFAULT 'link' CHECK (length(icon) BETWEEN 1 AND 32),
	sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
	is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CONSTRAINT guest_bio_links_title_length CHECK (length(title) BETWEEN 1 AND 80),
	CONSTRAINT guest_bio_links_destination_length CHECK (length(destination_url) BETWEEN 1 AND 2048)
);

CREATE INDEX IF NOT EXISTS idx_guest_bio_links_page_order
	ON guest_bio_links (guest_bio_page_id, sort_order, created_at, id);
CREATE INDEX IF NOT EXISTS idx_guest_bio_links_page_active
	ON guest_bio_links (guest_bio_page_id, is_active, sort_order);

-- Keep the global username reservation table consistent even if rows are
-- inserted or deleted directly (for example maintenance scripts). These are
-- new triggers only; existing triggers are untouched.
CREATE TRIGGER IF NOT EXISTS trg_users_username_reservation
AFTER INSERT ON users
BEGIN
	INSERT INTO bio_username_reservations (username, owner_type, owner_id, created_at)
	VALUES (NEW.username, 'account', NEW.id, NEW.created_at);
END;

CREATE TRIGGER IF NOT EXISTS trg_users_username_release
AFTER DELETE ON users
BEGIN
	DELETE FROM bio_username_reservations
	WHERE username = OLD.username AND owner_type = 'account' AND owner_id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_bio_pages_username_reservation
AFTER INSERT ON bio_pages
WHEN NEW.username IS NOT NULL
BEGIN
	INSERT INTO bio_username_reservations (username, owner_type, owner_id, created_at)
	SELECT NEW.username, 'bio_page', NEW.id, NEW.created_at
	WHERE NOT EXISTS (
		SELECT 1 FROM bio_username_reservations
		WHERE username = NEW.username
		  AND (
			(owner_type = 'account' AND owner_id = NEW.user_id) OR
			(owner_type = 'guest_bio_page' AND owner_id = NEW.id)
		  )
	);
END;

CREATE TRIGGER IF NOT EXISTS trg_bio_pages_username_release
AFTER DELETE ON bio_pages
BEGIN
	DELETE FROM bio_username_reservations
	WHERE username = OLD.username AND owner_type = 'bio_page' AND owner_id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_guest_bio_pages_username_reservation
AFTER INSERT ON guest_bio_pages
BEGIN
	INSERT INTO bio_username_reservations (username, owner_type, owner_id, created_at)
	SELECT NEW.username, 'guest_bio_page', NEW.id, NEW.created_at
	WHERE NOT EXISTS (
		SELECT 1 FROM bio_username_reservations
		WHERE username = NEW.username
		  AND owner_type = 'guest_bio_page' AND owner_id = NEW.id
	);
END;

CREATE TRIGGER IF NOT EXISTS trg_guest_bio_pages_username_release
AFTER DELETE ON guest_bio_pages
BEGIN
	DELETE FROM bio_username_reservations
	WHERE username = OLD.username AND owner_type = 'guest_bio_page' AND owner_id = OLD.id;
END;

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '6')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
