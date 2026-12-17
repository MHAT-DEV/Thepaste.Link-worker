# D1 migrations

Migrations in this directory are **additive and non-destructive**. Never edit a migration after it has been applied to a remote database; add a new numbered file instead.

## Files

- `0001_foundation.sql` — Phase 1 baseline (`app_meta` table and `schema_version`).
- `0002_auth.sql` — Phase 2 additive authentication schema: `users`, `sessions`, `auth_rate_limits`, indexes, unique constraints, and `schema_version = 2`. It does not drop, rename, or modify existing tables.
- `0003_short_links.sql` - Phase 3 additive URL shortener schema: `short_links` (polymorphic guest/member ownership, unique code, status/expiry/click count, indexes), `daily_link_quotas` (Bangkok quota day key + `last_token` for atomic creation gating), `user_preferences` (member language), and `schema_version = 3`. Existing tables/migrations are untouched.
- `0004_bio_pages.sql` - Phase 4 additive Link-in-Bio schema: `bio_pages` (one page per member via unique `user_id` FK to `users`, bounded text, hex colour/flag checks), `bio_links` (cascading FK to `bio_pages`, bounded text, sort order/active checks, order/active indexes), and `schema_version = 4`. Existing tables/migrations are untouched.
- `0005_pastes.sql` - Phase 5 additive pastebin schema: `pastes` (guest/member ownership, guest hash-only identity, content types/visibility/expiry checks, owner/expiry indexes), and `schema_version = 5`.
- `0006_bio_guest_claim.sql` - Phase 1 Bio completion additive schema: nullable `bio_pages.username` with backfill + partial unique index, `bio_username_reservations` (global account/Bio username reservation with backfill and consistency triggers), `guest_bio_pages`/`guest_bio_links` (guest ownership keyed only by SHA-256 guest cookie hash, one page per guest, cascading links), and `schema_version = 6`. No existing table, column, trigger, or index is dropped or renamed.

## Rules

- File names use `NNNN_short_description.sql` (for example `0002_auth.sql`).
- Never drop or rename existing tables, columns, triggers, or indexes in a migration that may run against production.
- Never touch D1's internal bookkeeping tables.
- Remote migrations are applied only after explicit approval. Phase 4 does not apply anything remotely; local migration tests only.

## Local commands

```powershell
npx wrangler d1 migrations list thepaste-db --local
npx wrangler d1 migrations apply thepaste-db --local
```

## Remote commands (approval required)

Do not run these during Phase 4:

```powershell
npx wrangler d1 migrations list thepaste-db --remote
npx wrangler d1 migrations apply thepaste-db --remote
```

## 0007_phase2_profiles_security.sql

Additive Phase 2 migration. It never drops or rewrites existing tables or rows:

- adds nullable `users.avatar_key` for the account avatar;
- adds `password_hash`/`password_version` to `short_links`, `pastes`, `guest_bio_pages`, and (on the new member table) `member_bio_pages`;
- creates `access_grants` (stores only SHA-256 hashes of opaque grant tokens, scoped by item type/id, with expiry and revocation);
- creates `bio_avatar_daily_updates` keyed by page scope and Asia/Bangkok `YYYY-MM-DD`;
- creates `member_bio_pages` and `member_bio_links`, copies every existing `bio_pages`/`bio_links` row with its original ID, username, content, ordering, avatar key, publish state, and timestamps, then verifies the row counts and IDs before committing;
- creates triggers that enforce the five-page member cap (`bio_page_limit_reached`) and global username reservations against the existing `bio_username_reservations` table;
- sets `app_meta.schema_version = '7'`.

Legacy `bio_pages`/`bio_links` tables remain in place during the compatibility window (expand-only). If the migration's verification query fails, the migration aborts instead of silently losing rows. Rollback is a restore from backup; never reverse this migration by deleting the legacy tables.

## 0008_appeals_preferences_stats.sql

Additive feature-improvement migration; no existing table/row/trigger is dropped or rewritten:

- creates `user_theme_preferences` and `user_roles` (explicit reviewer/admin role assignments; no self-service role endpoint);
- creates `appeals`, `appeal_evidence`, `appeal_domain_verifications`, `appeal_status_history`, `appeal_decisions`, and `appeal_rate_limits` with indexes and status/type/category checks;
- creates single-row `platform_stats` initialized from existing `short_links`, `member_bio_pages` + `guest_bio_pages`, and `pastes` counts;
- adds INSERT/DELETE triggers on eligible short links, Bio pages, and pastes that maintain the three aggregate counters and `updated_at`; triggers never expose private data;
- sets `app_meta.schema_version = '8'`.

## 0009_feedback_centre.sql

Additive Feedback Centre migration; no existing table, row, trigger, or migration is dropped or rewritten:

- creates `feedback` (server-verified member/guest ownership, public/private visibility, categories, statuses, priorities, labels resolution summary, optional contact/evidence/technical fields, timestamps);
- creates `feedback_comments` (comments and threaded replies with server-side author identity), `feedback_labels` and `feedback_label_links`;
- creates `feedback_votes` with unique partial indexes per member and per guest identity so duplicate votes cannot be stored;
- creates `feedback_status_history` and `feedback_revisions` to preserve original submissions, edits, and status/priority transitions for auditing;
- creates `feedback_rate_limits` for fixed-window rate limiting;
- sets `app_meta.schema_version = '9'`.

Rollback is a restore from backup; do not drop tables or delete rows as a rollback strategy. Text Sharing reuses the existing `pastes` schema and routes; the additive migration does not alter existing paste rows. The stats triggers update the aggregate row with a second SQL change, so existing application code treats successful inserts as `changes > 0` rather than exactly `1`.
