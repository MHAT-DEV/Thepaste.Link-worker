-- 0004_bio_pages.sql
-- Phase 4 Link-in-Bio tables. Additive only: existing tables are not dropped,
-- renamed, or rewritten. A member owns at most one bio page through a unique
-- user_id foreign key; links cascade with their page. Both tables use SQLite
-- CHECK constraints for structural invariants and safe bounded text.

CREATE TABLE IF NOT EXISTS bio_pages (
	id TEXT PRIMARY KEY NOT NULL,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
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
	CONSTRAINT bio_pages_user_id_unique UNIQUE (user_id),
	CONSTRAINT bio_pages_title_length CHECK (length(title) BETWEEN 1 AND 80),
	CONSTRAINT bio_pages_description_length CHECK (length(description) <= 280)
);

CREATE INDEX IF NOT EXISTS idx_bio_pages_published ON bio_pages (is_published);
CREATE INDEX IF NOT EXISTS idx_bio_pages_updated_at ON bio_pages (updated_at);

CREATE TABLE IF NOT EXISTS bio_links (
	id TEXT PRIMARY KEY NOT NULL,
	bio_page_id TEXT NOT NULL REFERENCES bio_pages (id) ON DELETE CASCADE,
	title TEXT NOT NULL,
	destination_url TEXT NOT NULL,
	icon TEXT NOT NULL DEFAULT 'link' CHECK (length(icon) BETWEEN 1 AND 32),
	sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
	is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CONSTRAINT bio_links_title_length CHECK (length(title) BETWEEN 1 AND 80),
	CONSTRAINT bio_links_destination_length CHECK (length(destination_url) BETWEEN 1 AND 2048)
);

CREATE INDEX IF NOT EXISTS idx_bio_links_page_order ON bio_links (bio_page_id, sort_order, created_at, id);
CREATE INDEX IF NOT EXISTS idx_bio_links_page_active ON bio_links (bio_page_id, is_active, sort_order);

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '4')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
