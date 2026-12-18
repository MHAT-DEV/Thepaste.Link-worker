-- 0010_abuse_identity.sql
-- Additive guest abuse-signal schema. Existing tables, rows, triggers, and
-- indexes are untouched.
--
-- * `guest_identity_registry` keeps a server-side history for every guest
--   identity hash that has been issued. IP and network values are HMAC
--   pseudonyms, never raw addresses.
-- * `abuse_events` is an append-only, privacy-conscious audit trail. Its
--   optional `details` JSON contains counters only, never IPs, cookies,
--   user agents, destinations, or user content.
-- * Indexes keep identity issuance, reset detection, and retention queries
--   bounded.
-- * Sets `app_meta.schema_version = '10'`.

CREATE TABLE IF NOT EXISTS guest_identity_registry (
	guest_key_hash TEXT PRIMARY KEY NOT NULL,
	ip_key TEXT NOT NULL,
	network_key TEXT NOT NULL,
	first_seen_at TEXT NOT NULL,
	last_seen_at TEXT NOT NULL,
	risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score >= 0),
	risk_reason TEXT,
	restricted_until TEXT,
	created_at TEXT NOT NULL,
	CONSTRAINT guest_identity_registry_hash_format CHECK (
		length(guest_key_hash) = 64 AND guest_key_hash NOT GLOB '*[^0-9a-f]*'
	),
	CONSTRAINT guest_identity_registry_ip_key_format CHECK (
		length(ip_key) = 64 AND ip_key NOT GLOB '*[^0-9a-f]*'
	),
	CONSTRAINT guest_identity_registry_network_key_format CHECK (
		length(network_key) = 64 AND network_key NOT GLOB '*[^0-9a-f]*'
	)
);

CREATE INDEX IF NOT EXISTS idx_guest_identity_registry_network_seen
	ON guest_identity_registry (network_key, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_guest_identity_registry_ip_seen
	ON guest_identity_registry (ip_key, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_guest_identity_registry_restricted
	ON guest_identity_registry (restricted_until);

CREATE TABLE IF NOT EXISTS abuse_events (
	id TEXT PRIMARY KEY NOT NULL,
	event_type TEXT NOT NULL,
	ip_key TEXT NOT NULL,
	network_key TEXT NOT NULL,
	guest_key_hash TEXT,
	risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score >= 0),
	details TEXT,
	created_at TEXT NOT NULL,
	CONSTRAINT abuse_events_ip_key_format CHECK (
		length(ip_key) = 64 AND ip_key NOT GLOB '*[^0-9a-f]*'
	),
	CONSTRAINT abuse_events_network_key_format CHECK (
		length(network_key) = 64 AND network_key NOT GLOB '*[^0-9a-f]*'
	),
	CONSTRAINT abuse_events_guest_hash_format CHECK (
		guest_key_hash IS NULL OR (
			length(guest_key_hash) = 64 AND guest_key_hash NOT GLOB '*[^0-9a-f]*'
		)
	)
);

CREATE INDEX IF NOT EXISTS idx_abuse_events_network_created
	ON abuse_events (network_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_abuse_events_guest_created
	ON abuse_events (guest_key_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_abuse_events_created
	ON abuse_events (created_at);

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '10')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
