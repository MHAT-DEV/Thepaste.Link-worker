# D1 migrations

Migrations in this directory are **data-preserving**. Never edit a migration after it has been applied to a remote database; add a new numbered file instead.

Current schema head: **`0013_analytics.sql` (schema version 13)**. `app_meta.schema_version` records the head; it is documentation and test metadata, not a runtime feature flag. The Worker never reads it.

> [!NOTE]
> `0012` replaces one trigger (`DROP TRIGGER` + recreate) and `0007` drops only its own temporary verification table. No migration deletes or rewrites application rows.

## Files

- `0001_foundation.sql` — Phase 1 baseline (`app_meta` table and `schema_version`).
- `0002_auth.sql` — Phase 2 additive authentication schema: `users`, `sessions`, `auth_rate_limits`, indexes, unique constraints, and `schema_version = 2`. It does not drop, rename, or modify existing tables.
- `0003_short_links.sql` - Phase 3 additive URL shortener schema: `short_links` (polymorphic guest/member ownership, unique code, status/expiry/click count, indexes), `daily_link_quotas` (Bangkok quota day key + `last_token` for atomic creation gating), `user_preferences` (member language), and `schema_version = 3`. Existing tables/migrations are untouched.
- `0004_bio_pages.sql` - Phase 4 additive Link-in-Bio schema: `bio_pages` (one page per member via unique `user_id` FK to `users`, bounded text, hex colour/flag checks), `bio_links` (cascading FK to `bio_pages`, bounded text, sort order/active checks, order/active indexes), and `schema_version = 4`. Existing tables/migrations are untouched.
- `0005_pastes.sql` - Phase 5 additive pastebin schema: `pastes` (guest/member ownership, guest hash-only identity, content types/visibility/expiry checks, owner/expiry indexes), and `schema_version = 5`.
- `0006_bio_guest_claim.sql` - Phase 1 Bio completion additive schema: nullable `bio_pages.username` with backfill + partial unique index, `bio_username_reservations` (global account/Bio username reservation with backfill and consistency triggers), `guest_bio_pages`/`guest_bio_links` (guest ownership keyed only by SHA-256 guest cookie hash, one page per guest, cascading links), and `schema_version = 6`. No existing table, column, trigger, or index is dropped or renamed.
- `0007_phase2_profiles_security.sql` - Expand-only Phase 2 schema: account avatar key, item password hashes/versions, hashed access grants, Bangkok avatar daily counters, and new `member_bio_pages`/`member_bio_links` tables copied from the legacy Bio tables with count/ID verification. See the detailed section below.
- `0008_appeals_preferences_stats.sql` - Additive theme preferences, `user_roles`, appeals tables, and the maintained `platform_stats` aggregate with triggers. See below.
- `0009_feedback_centre.sql` - Additive Feedback Centre tables for submissions, comments, labels, votes, status history, revisions, and rate limits. See below.
- `0010_abuse_identity.sql` - Additive guest abuse-signal history: `guest_identity_registry` (HMAC IP/network pseudonyms, risk score, temporary restriction) and `abuse_events` (append-only HMAC-only audit rows), with bounded lookup indexes and `schema_version = 10`. No existing table, row, trigger, or index is changed.
- `0011_admin_bootstrap.sql` - Additive administrator bootstrap: `users.must_change_password` default `0`, `admin_bootstrap` single-row permanent guard plus encrypted one-time credentials, `security_audit_events`, a `user_roles(role)` index, and `schema_version = 11`. Existing users, roles, sessions, and content are preserved.
- `0012_member_tiers.sql` - Replaces only the member Bio page cap trigger with a tier-aware guard (Free 5, Moderator 10, Administrator unlimited) and sets `schema_version = 12`. No user, role, page, link, or content row changes.
- `0013_analytics.sql` - Additive delayed-analytics storage: scoped aggregate events, long-term daily aggregates, and coarse rejection counters with bounded indexes. No existing table, row, trigger, index, or operational counter changes. See below.

## Rules

- File names use `NNNN_short_description.sql` (for example `0002_auth.sql`).
- Never drop or rename existing tables, columns, triggers, or indexes in a migration that may run against production.
- Never touch D1's internal bookkeeping tables.
- Remote migrations are applied only after explicit approval. Never run them as part of a documentation, test, or deploy step.

## Local commands

```powershell
npx wrangler d1 migrations list thepaste-db --local
npx wrangler d1 migrations apply thepaste-db --local
```

## Remote commands (approval required)

Remote migrations change production state and require explicit approval:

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
- creates triggers that enforce the five-page member cap (`bio_page_limit_reached`) and global username reservations against the existing `bio_username_reservations` table; the cap trigger was later replaced by `0012` with tier-aware limits;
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

## 0010_abuse_identity.sql

Additive anti-abuse migration; no existing table, row, trigger, or index is dropped or rewritten:

- creates `guest_identity_registry`, keyed by the existing SHA-256 guest identity hash, with HMAC IP/network pseudonyms, first/last seen timestamps, a bounded risk score/reason, and an optional temporary restriction;
- creates append-only `abuse_events` with HMAC-only network fields and optional counter-only JSON details (never raw IPs, cookies, user agents, destinations, or content);
- adds indexes for network/IP recency, active restrictions, and abuse-event retention queries;
- sets `app_meta.schema_version = '10'`.

The previous Worker version ignores the new tables, so the safe sequence is: apply `0010` (expand), verify the schema, then deploy the new Worker. Registry history starts lazily on the next successful creation; existing cookies and ownership rows are unchanged. Rollback to the previous Worker version is safe because it never reads the new tables. Do not use table drops or row deletion as rollback.

## 0011_admin_bootstrap.sql

Additive administrator bootstrap migration; no existing table, row, trigger, or index is dropped or rewritten:

- adds `users.must_change_password` with default `0`, so every existing account keeps its current behavior;
- adds the `user_roles(role)` lookup index;
- creates single-row `admin_bootstrap`, which permanently records `pending`, `claimed`, or `existing` state and stores only AES-GCM-encrypted one-time credentials;
- creates credential-free `security_audit_events` for bootstrap and password-change events;
- sets `app_meta.schema_version = '11'`.

Apply `0011` before deploying the Worker that reads the new column/tables. The previous Worker remains compatible with the expanded schema and is a safe rollback target. Never recreate a claimed bootstrap or overwrite an existing administrator; see [docs/ADMIN.md](../docs/ADMIN.md).

## 0012_member_tiers.sql

Data-preserving trigger replacement; no table, column, index, or row is dropped:

- drops and recreates only `trg_member_bio_pages_limit`;
- Free Members keep the existing 5-page cap, Moderators (`reviewer`) receive 10, and Administrators are not capped;
- sets `app_meta.schema_version = '12'`.

The Worker also checks the live tier before every create/claim, so mixed-version rollout is safe: the previous Worker keeps the 5-page application cap while the new trigger can only be more permissive for elevated roles. Rollback to the previous Worker does not remove pages and simply restores the 5-page application cap. Existing pages are never deleted or rewritten when a role changes.

## 0013_analytics.sql

Additive analytics migration; no existing table, row, trigger, index, or counter is dropped or rewritten:

- creates `analytics_events`, a scoped append-only event table. Exactly one of `owner_user_id` or `guest_key_hash` is set; `visitor_key` is a 64-hex daily-rotating HMAC; dimensions are fixed enum/host buckets; `created_at` is a 24-character UTC ISO timestamp;
- creates indexes for timestamp ranges, member scope, guest scope, content lookup, and day/visitor grouping;
- creates `analytics_daily` for long-term per-day/per-content aggregates and `analytics_rejections` for identifier-free per-day/reason counters;
- sets `app_meta.schema_version = '13'`.

The migration does not modify `platform_stats`, `short_links.click_count`, or any homepage counter. The previous Worker ignores the new tables, so it is a safe rollback target. Apply `0013` (expand), verify, then deploy the Worker that writes and reads it. Rollback is a restore from backup; never drop tables or delete rows as a rollback strategy. Retention is implemented in the Worker (`runAnalyticsMaintenance`) and requires no schema change.
