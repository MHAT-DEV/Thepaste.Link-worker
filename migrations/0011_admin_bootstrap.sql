-- 0011_admin_bootstrap.sql
-- Additive initial-admin bootstrap and mandatory-password-change schema.
-- No existing user, session, role, or content row is rewritten.

ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
	CHECK (must_change_password IN (0, 1));

CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles (role);

-- Single-row ownership marker. It survives deletion of the initial admin so a
-- later deployment can never recreate credentials. Status:
--   pending  = generated admin exists, encrypted one-time credentials await claim
--   claimed  = credentials were retrieved once and destroyed
--   existing = an administrator already existed before bootstrap ran
CREATE TABLE IF NOT EXISTS admin_bootstrap (
	id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
	status TEXT NOT NULL CHECK (status IN ('pending', 'claimed', 'existing')),
	user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	credential_ciphertext TEXT,
	credential_iv TEXT,
	credential_salt TEXT,
	created_at TEXT NOT NULL,
	claimed_at TEXT,
	updated_at TEXT NOT NULL,
	CONSTRAINT admin_bootstrap_pending_credentials CHECK (
		status != 'pending' OR (
			credential_ciphertext IS NOT NULL AND
			credential_iv IS NOT NULL AND
			credential_salt IS NOT NULL
		)
	)
);

-- Credential-free security audit trail. Details are bounded operational
-- metadata only; passwords, hashes, cookies, and bootstrap secrets never go in.
CREATE TABLE IF NOT EXISTS security_audit_events (
	id TEXT PRIMARY KEY NOT NULL,
	event_type TEXT NOT NULL,
	actor_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	target_user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
	details TEXT,
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_audit_events_type_created
	ON security_audit_events (event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_audit_events_actor_created
	ON security_audit_events (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_audit_events_target_created
	ON security_audit_events (target_user_id, created_at DESC);

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '11')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
