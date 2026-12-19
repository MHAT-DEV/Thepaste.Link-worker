-- 0013_analytics.sql
-- Additive first-party analytics storage for the delayed (24-hour) statistics
-- system. No existing table, column, trigger, index, or row is changed.
--
-- Privacy invariants:
-- * `visitor_key` is an HMAC pseudonym rotated every UTC day. Raw IP
--   addresses, user agents, cookies, and content are never stored.
-- * `owner_user_id` / `guest_key_hash` scope events to their owner so member
--   and guest reports can never read each other's rows. Exactly one is set.
-- * Events are append-only. Daily aggregates preserve long-term history after
--   raw events are pruned by the retention policy.
--
-- The 24-hour delay is a query-time rule (`created_at <= now - 24h`), not a
-- property of storage, so operators can still audit recent rows directly.

CREATE TABLE IF NOT EXISTS analytics_events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	event_type TEXT NOT NULL CHECK (event_type IN ('view', 'bio_link_click')),
	content_type TEXT NOT NULL CHECK (content_type IN ('short_link', 'paste', 'bio')),
	content_id TEXT NOT NULL CHECK (length(content_id) BETWEEN 1 AND 128),
	bio_link_id TEXT,
	owner_user_id TEXT,
	guest_key_hash TEXT,
	visitor_key TEXT NOT NULL CHECK (
		length(visitor_key) = 64 AND visitor_key NOT GLOB '*[^0-9a-f]*'
	),
	day_key TEXT NOT NULL CHECK (length(day_key) = 10),
	country TEXT CHECK (
		country IS NULL OR (
			length(country) = 2 AND country = upper(country)
		)
	),
	device TEXT NOT NULL CHECK (device IN ('desktop', 'mobile', 'tablet', 'other')),
	browser TEXT NOT NULL CHECK (browser IN ('chrome', 'safari', 'firefox', 'edge', 'other')),
	os TEXT NOT NULL CHECK (os IN ('windows', 'macos', 'ios', 'android', 'linux', 'other')),
	referrer TEXT NOT NULL DEFAULT 'direct' CHECK (length(referrer) BETWEEN 1 AND 128),
	created_at TEXT NOT NULL CHECK (length(created_at) = 24),
	CONSTRAINT analytics_events_owner_scope CHECK (
		(owner_user_id IS NOT NULL AND guest_key_hash IS NULL) OR
		(owner_user_id IS NULL AND guest_key_hash IS NOT NULL)
	),
	CONSTRAINT analytics_events_guest_hash_format CHECK (
		guest_key_hash IS NULL OR (
			length(guest_key_hash) = 64 AND guest_key_hash NOT GLOB '*[^0-9a-f]*'
		)
	),
	CONSTRAINT analytics_events_event_shape CHECK (
		(event_type = 'view' AND bio_link_id IS NULL) OR
		(event_type = 'bio_link_click' AND content_type = 'bio' AND bio_link_id IS NOT NULL)
	)
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created
	ON analytics_events (created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_events_owner_created
	ON analytics_events (owner_user_id, created_at)
	WHERE owner_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_analytics_events_guest_created
	ON analytics_events (guest_key_hash, created_at)
	WHERE guest_key_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_analytics_events_content_created
	ON analytics_events (content_type, content_id, created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_events_day_visitor
	ON analytics_events (day_key, visitor_key);

-- Long-term daily aggregates. Written by the lazy maintenance pass immediately
-- before raw events older than the raw retention window are pruned.
CREATE TABLE IF NOT EXISTS analytics_daily (
	day_key TEXT NOT NULL,
	content_type TEXT NOT NULL CHECK (content_type IN ('short_link', 'paste', 'bio')),
	content_id TEXT NOT NULL,
	views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
	unique_visitors INTEGER NOT NULL DEFAULT 0 CHECK (unique_visitors >= 0),
	bio_link_clicks INTEGER NOT NULL DEFAULT 0 CHECK (bio_link_clicks >= 0),
	updated_at TEXT NOT NULL,
	PRIMARY KEY (day_key, content_type, content_id)
);

CREATE INDEX IF NOT EXISTS idx_analytics_daily_content
	ON analytics_daily (content_type, content_id, day_key);

-- Coarse, identifier-free counters for rejected collection attempts.
CREATE TABLE IF NOT EXISTS analytics_rejections (
	day_key TEXT NOT NULL,
	reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 48),
	rejected_count INTEGER NOT NULL DEFAULT 0 CHECK (rejected_count >= 0),
	updated_at TEXT NOT NULL,
	PRIMARY KEY (day_key, reason)
);

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '13')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
