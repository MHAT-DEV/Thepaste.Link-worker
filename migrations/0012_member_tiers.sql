-- 0012_member_tiers.sql
-- Role-aware member Bio page cap. No existing page, user, role, or content row
-- is changed; only the D1 safety trigger is replaced with the tier-aware rule.
--
-- Stored roles map to membership tiers:
--   no row   -> Free Member: 5 Bio pages
--   reviewer -> Moderator:   10 Bio pages
--   admin    -> Administrator: unlimited Bio pages
--
-- The Worker also checks the current tier on every create/claim. This trigger
-- remains the last-resort atomic guard against bypassing the application.

DROP TRIGGER IF EXISTS trg_member_bio_pages_limit;

CREATE TRIGGER trg_member_bio_pages_limit
BEFORE INSERT ON member_bio_pages
WHEN NOT EXISTS (
		SELECT 1 FROM user_roles WHERE user_id = NEW.user_id AND role = 'admin'
	)
	AND (SELECT COUNT(*) FROM member_bio_pages WHERE user_id = NEW.user_id) >=
		CASE
			WHEN EXISTS (
				SELECT 1 FROM user_roles WHERE user_id = NEW.user_id AND role = 'reviewer'
			) THEN 10
			ELSE 5
		END
BEGIN
	SELECT RAISE(ABORT, 'bio_page_limit_reached');
END;

INSERT INTO app_meta (key, value)
VALUES ('schema_version', '12')
ON CONFLICT(key) DO UPDATE SET
	value = excluded.value,
	updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
