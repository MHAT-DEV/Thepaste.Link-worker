-- 0008_appeals_preferences_stats.sql
-- Additive feature improvements: theme preference sync, appeals / dispute
-- resolution infrastructure, and maintained platform statistics counters.
-- No existing table, column, trigger, index, or row is modified or deleted.

-- ---------------------------------------------------------------------------
-- Theme preference for authenticated members
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS user_theme_preferences (
	user_id TEXT PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	theme TEXT NOT NULL CHECK (theme IN ('light', 'dark', 'system')),
	updated_at TEXT NOT NULL
);

-- Reviewer authorization for appeal moderation. Absence means ordinary member.
-- Roles are assigned out-of-band (no self-service or public admin endpoint).
CREATE TABLE IF NOT EXISTS user_roles (
	user_id TEXT PRIMARY KEY NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	role TEXT NOT NULL CHECK (role IN ('reviewer', 'admin')),
	created_at TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Appeals & dispute resolution
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS appeals (
	id TEXT PRIMARY KEY NOT NULL,
	reference TEXT NOT NULL,
	appeal_type TEXT NOT NULL CHECK (appeal_type IN ('service_user', 'domain_owner')),
	status TEXT NOT NULL CHECK (
		status IN (
			'SUBMITTED',
			'PENDING_VERIFICATION',
			'UNDER_REVIEW',
			'NEED_MORE_INFO',
			'ACCEPTED',
			'PARTIALLY_ACCEPTED',
			'REJECTED',
			'CLOSED',
			'DUPLICATE',
			'WITHDRAWN'
		)
	),
	category TEXT NOT NULL CHECK (
		category IN (
			'FALSE_POSITIVE',
			'INCORRECT_SECURITY_WARNING',
			'COUNTRY_POLICY_DECISION',
			'OUTDATED_THREAT',
			'ENFORCEMENT_DISPUTE',
			'DOMAIN_ENFORCEMENT'
		)
	),
	subject TEXT NOT NULL DEFAULT '',
	domain TEXT,
	explanation TEXT NOT NULL CHECK (length(explanation) BETWEEN 1 AND 4000),
	contact_email TEXT,
	submitter_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	scopes_json TEXT NOT NULL DEFAULT '[]',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CONSTRAINT appeals_reference_unique UNIQUE (reference),
	CONSTRAINT appeals_reference_length CHECK (length(reference) BETWEEN 20 AND 128),
	CONSTRAINT appeals_subject_length CHECK (length(subject) <= 512),
	CONSTRAINT appeals_explanation_length CHECK (length(explanation) <= 4000),
	CONSTRAINT appeals_contact_email_length CHECK (
		contact_email IS NULL OR length(contact_email) <= 320
	),
	CONSTRAINT appeals_scopes_not_empty CHECK (json_valid(scopes_json))
);

CREATE INDEX IF NOT EXISTS idx_appeals_type_status ON appeals (appeal_type, status);
CREATE INDEX IF NOT EXISTS idx_appeals_created_at ON appeals (created_at);
CREATE INDEX IF NOT EXISTS idx_appeals_domain ON appeals (domain);
CREATE INDEX IF NOT EXISTS idx_appeals_submitter ON appeals (submitter_user_id);

-- Private evidence references. Never auto-fetched and never returned publicly.
CREATE TABLE IF NOT EXISTS appeal_evidence (
	id TEXT PRIMARY KEY NOT NULL,
	appeal_id TEXT NOT NULL REFERENCES appeals (id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('reference_url', 'reference_text')),
	value TEXT NOT NULL CHECK (length(value) BETWEEN 1 AND 1000),
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appeal_evidence_appeal ON appeal_evidence (appeal_id);

-- Domain ownership proof challenge. Only a hash of the challenge value is kept.
CREATE TABLE IF NOT EXISTS appeal_domain_verifications (
	id TEXT PRIMARY KEY NOT NULL,
	appeal_id TEXT NOT NULL REFERENCES appeals (id) ON DELETE CASCADE,
	domain TEXT NOT NULL CHECK (length(domain) BETWEEN 1 AND 253),
	method TEXT NOT NULL CHECK (method IN ('dns_txt', 'manual')),
	status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'failed')),
	record_name TEXT NOT NULL CHECK (length(record_name) BETWEEN 1 AND 320),
	challenge_hash TEXT NOT NULL CHECK (
		length(challenge_hash) = 64 AND challenge_hash NOT GLOB '*[^0-9a-f]*'
	),
	attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
	verified_at TEXT,
	verified_by_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	verification_note TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CONSTRAINT appeal_domain_verifications_appeal_unique UNIQUE (appeal_id)
);

CREATE INDEX IF NOT EXISTS idx_appeal_domain_verifications_status
	ON appeal_domain_verifications (status);

-- Every workflow transition with actor snapshot and timestamp.
CREATE TABLE IF NOT EXISTS appeal_status_history (
	id TEXT PRIMARY KEY NOT NULL,
	appeal_id TEXT NOT NULL REFERENCES appeals (id) ON DELETE CASCADE,
	from_status TEXT,
	to_status TEXT NOT NULL,
	actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'submitter', 'reviewer')),
	actor_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	actor_reference TEXT NOT NULL,
	reason TEXT,
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appeal_status_history_appeal
	ON appeal_status_history (appeal_id, created_at);
CREATE INDEX IF NOT EXISTS idx_appeal_status_history_reviewer
	ON appeal_status_history (actor_user_id);

-- Explicit reviewer decisions with scope/country/policy/enforcement detail.
-- Decisions are records only; they never mutate threat enforcement automatically.
CREATE TABLE IF NOT EXISTS appeal_decisions (
	id TEXT PRIMARY KEY NOT NULL,
	appeal_id TEXT NOT NULL REFERENCES appeals (id) ON DELETE CASCADE,
	reviewer_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	reviewer_reference TEXT NOT NULL,
	decision TEXT NOT NULL CHECK (
		decision IN ('ACCEPTED', 'PARTIALLY_ACCEPTED', 'REJECTED')
	),
	reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 4000),
	affected_scopes_json TEXT NOT NULL,
	countries_json TEXT NOT NULL,
	policies_json TEXT NOT NULL,
	enforcement_changes_json TEXT NOT NULL,
	created_at TEXT NOT NULL,
	CONSTRAINT appeal_decisions_appeal_unique UNIQUE (appeal_id)
);

CREATE INDEX IF NOT EXISTS idx_appeal_decisions_reviewer
	ON appeal_decisions (reviewer_user_id);

-- Dedicated fixed-window rate limit counters for appeal submissions/lookups.
CREATE TABLE IF NOT EXISTS appeal_rate_limits (
	key TEXT PRIMARY KEY NOT NULL,
	action TEXT NOT NULL,
	attempt_count INTEGER NOT NULL,
	window_started_at INTEGER NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appeal_rate_limits_updated_at
	ON appeal_rate_limits (updated_at);

-- ---------------------------------------------------------------------------
-- Maintained platform statistics aggregates
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS platform_stats (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	short_urls_total INTEGER NOT NULL DEFAULT 0 CHECK (short_urls_total >= 0),
	bio_profiles_total INTEGER NOT NULL DEFAULT 0 CHECK (bio_profiles_total >= 0),
	paste_shares_total INTEGER NOT NULL DEFAULT 0 CHECK (paste_shares_total >= 0),
	updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO platform_stats (
	id, short_urls_total, bio_profiles_total, paste_shares_total, updated_at
)
VALUES (
	1,
	(SELECT COUNT(*) FROM short_links),
	(SELECT COUNT(*) FROM member_bio_pages) + (SELECT COUNT(*) FROM guest_bio_pages),
	(SELECT COUNT(*) FROM pastes),
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_short_links_insert
AFTER INSERT ON short_links
BEGIN
	UPDATE platform_stats
	SET short_urls_total = short_urls_total + 1,
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_short_links_delete
AFTER DELETE ON short_links
BEGIN
	UPDATE platform_stats
	SET short_urls_total = MAX(short_urls_total - 1, 0),
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_member_bio_pages_insert
AFTER INSERT ON member_bio_pages
BEGIN
	UPDATE platform_stats
	SET bio_profiles_total = bio_profiles_total + 1,
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_member_bio_pages_delete
AFTER DELETE ON member_bio_pages
BEGIN
	UPDATE platform_stats
	SET bio_profiles_total = MAX(bio_profiles_total - 1, 0),
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_guest_bio_pages_insert
AFTER INSERT ON guest_bio_pages
BEGIN
	UPDATE platform_stats
	SET bio_profiles_total = bio_profiles_total + 1,
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_guest_bio_pages_delete
AFTER DELETE ON guest_bio_pages
BEGIN
	UPDATE platform_stats
	SET bio_profiles_total = MAX(bio_profiles_total - 1, 0),
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_pastes_insert
AFTER INSERT ON pastes
BEGIN
	UPDATE platform_stats
	SET paste_shares_total = paste_shares_total + 1,
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

CREATE TRIGGER IF NOT EXISTS trg_platform_stats_pastes_delete
AFTER DELETE ON pastes
BEGIN
	UPDATE platform_stats
	SET paste_shares_total = MAX(paste_shares_total - 1, 0),
		updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
	WHERE id = 1;
END;

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '8')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
