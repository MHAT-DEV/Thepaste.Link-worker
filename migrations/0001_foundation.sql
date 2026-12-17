-- 0001_foundation.sql
-- Non-destructive Phase 1 baseline for thePaste.link.
-- D1 manages its own d1_migrations bookkeeping table.
-- Application tables arrive in later phases through additive migrations only.

CREATE TABLE IF NOT EXISTS app_meta (
	key TEXT PRIMARY KEY NOT NULL,
	value TEXT NOT NULL,
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_version', '1');
