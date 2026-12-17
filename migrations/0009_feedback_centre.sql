-- 0009_feedback_centre.sql
-- Additive schema for the Feedback Centre: submissions, comments/replies,
-- labels, votes, status history, revisions, and rate limits.
-- Existing tables, records, and application data are preserved.

CREATE TABLE IF NOT EXISTS feedback (
	id TEXT PRIMARY KEY NOT NULL,
	reference TEXT NOT NULL UNIQUE,
	category TEXT NOT NULL CHECK (
		category IN ('BUG_REPORT', 'FEATURE_REQUEST', 'SERVICE_REQUEST', 'GENERAL_FEEDBACK')
	),
	title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 160),
	description TEXT NOT NULL CHECK (length(description) BETWEEN 10 AND 8000),
	reproduction_steps TEXT NOT NULL DEFAULT '' CHECK (length(reproduction_steps) <= 6000),
	expected_behavior TEXT NOT NULL DEFAULT '' CHECK (length(expected_behavior) <= 4000),
	actual_behavior TEXT NOT NULL DEFAULT '' CHECK (length(actual_behavior) <= 4000),
	browser_info TEXT NOT NULL DEFAULT '' CHECK (length(browser_info) <= 200),
	os_info TEXT NOT NULL DEFAULT '' CHECK (length(os_info) <= 200),
	device_info TEXT NOT NULL DEFAULT '' CHECK (length(device_info) <= 200),
	evidence_urls_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(evidence_urls_json)),
	contact_email TEXT CHECK (contact_email IS NULL OR length(contact_email) <= 320),
	visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
	status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
		status IN (
			'OPEN', 'UNDER_REVIEW', 'PLANNED', 'IN_PROGRESS', 'NEED_MORE_INFO',
			'COMPLETED', 'REJECTED', 'DUPLICATE', 'CLOSED'
		)
	),
	priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (
		priority IN ('LOW', 'NORMAL', 'HIGH', 'CRITICAL')
	),
	resolution_summary TEXT NOT NULL DEFAULT '' CHECK (length(resolution_summary) <= 4000),
	owner_type TEXT NOT NULL CHECK (owner_type IN ('guest', 'member')),
	owner_user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	guest_key_hash TEXT CHECK (guest_key_hash IS NULL OR length(guest_key_hash) = 64),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CHECK (
		(owner_type = 'member' AND owner_user_id IS NOT NULL AND guest_key_hash IS NULL)
		OR (owner_type = 'guest' AND owner_user_id IS NULL AND guest_key_hash IS NOT NULL)
	)
);

CREATE INDEX IF NOT EXISTS idx_feedback_public_created
	ON feedback (visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_public_updated
	ON feedback (visibility, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_owner_user
	ON feedback (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_owner_guest
	ON feedback (guest_key_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_category_status
	ON feedback (category, status);
CREATE INDEX IF NOT EXISTS idx_feedback_duplicate
	ON feedback (owner_type, owner_user_id, guest_key_hash, category, lower(title), created_at);

CREATE TABLE IF NOT EXISTS feedback_comments (
	id TEXT PRIMARY KEY NOT NULL,
	feedback_id TEXT NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
	parent_comment_id TEXT REFERENCES feedback_comments (id) ON DELETE CASCADE,
	author_type TEXT NOT NULL CHECK (author_type IN ('guest', 'member')),
	author_user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	guest_key_hash TEXT CHECK (guest_key_hash IS NULL OR length(guest_key_hash) = 64),
	body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CHECK (
		(author_type = 'member' AND author_user_id IS NOT NULL AND guest_key_hash IS NULL)
		OR (author_type = 'guest' AND author_user_id IS NULL AND guest_key_hash IS NOT NULL)
	)
);

CREATE INDEX IF NOT EXISTS idx_feedback_comments_feedback
	ON feedback_comments (feedback_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_feedback_comments_parent
	ON feedback_comments (parent_comment_id);

CREATE TABLE IF NOT EXISTS feedback_labels (
	slug TEXT PRIMARY KEY NOT NULL CHECK (length(slug) BETWEEN 2 AND 32),
	name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feedback_label_links (
	feedback_id TEXT NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
	label_slug TEXT NOT NULL REFERENCES feedback_labels (slug) ON DELETE CASCADE,
	created_at TEXT NOT NULL,
	PRIMARY KEY (feedback_id, label_slug)
);

CREATE INDEX IF NOT EXISTS idx_feedback_label_links_label
	ON feedback_label_links (label_slug, feedback_id);

CREATE TABLE IF NOT EXISTS feedback_votes (
	id TEXT PRIMARY KEY NOT NULL,
	feedback_id TEXT NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
	voter_type TEXT NOT NULL CHECK (voter_type IN ('guest', 'member')),
	voter_user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	guest_key_hash TEXT CHECK (guest_key_hash IS NULL OR length(guest_key_hash) = 64),
	created_at TEXT NOT NULL,
	CHECK (
		(voter_type = 'member' AND voter_user_id IS NOT NULL AND guest_key_hash IS NULL)
		OR (voter_type = 'guest' AND voter_user_id IS NULL AND guest_key_hash IS NOT NULL)
	)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_votes_member_unique
	ON feedback_votes (feedback_id, voter_user_id)
	WHERE voter_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_votes_guest_unique
	ON feedback_votes (feedback_id, guest_key_hash)
	WHERE guest_key_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_feedback_votes_feedback
	ON feedback_votes (feedback_id);

CREATE TABLE IF NOT EXISTS feedback_status_history (
	id TEXT PRIMARY KEY NOT NULL,
	feedback_id TEXT NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
	from_status TEXT,
	to_status TEXT NOT NULL,
	from_priority TEXT,
	to_priority TEXT NOT NULL,
	actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'submitter', 'reviewer')),
	actor_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	actor_reference TEXT NOT NULL,
	reason TEXT CHECK (reason IS NULL OR length(reason) <= 1000),
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_feedback_status_history_feedback
	ON feedback_status_history (feedback_id, created_at ASC);

CREATE TABLE IF NOT EXISTS feedback_revisions (
	id TEXT PRIMARY KEY NOT NULL,
	feedback_id TEXT NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
	revision_number INTEGER NOT NULL CHECK (revision_number >= 1),
	editor_type TEXT NOT NULL CHECK (editor_type IN ('submitter', 'reviewer')),
	editor_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
	created_at TEXT NOT NULL,
	UNIQUE (feedback_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_feedback_revisions_feedback
	ON feedback_revisions (feedback_id, revision_number ASC);

CREATE TABLE IF NOT EXISTS feedback_rate_limits (
	key TEXT PRIMARY KEY NOT NULL,
	action TEXT NOT NULL,
	attempt_count INTEGER NOT NULL,
	window_started_at INTEGER NOT NULL,
	updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_feedback_rate_limits_updated_at
	ON feedback_rate_limits (updated_at);

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '9')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
