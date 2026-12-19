# Changelog

User-facing release notes are maintained inside the Documentation Centre, in both languages:

- English: [`src/content/docs/en/changelog.md`](src/content/docs/en/changelog.md) → <https://thepaste.link/docs/changelog>
- Thai: [`src/content/docs/th/changelog.md`](src/content/docs/th/changelog.md)

This file records repository-level milestones that are not user-facing release notes.

## Schema head: version 13

- `0013_analytics.sql` added the first-party delayed analytics store: scoped aggregate events, long-term daily aggregates, and coarse rejection counters. No existing row or counter was changed.
- `0012_member_tiers.sql` replaced the member Bio page cap trigger with tier-aware limits: Free 5, Moderator 10, Administrator unlimited. No rows were changed.
- `0011_admin_bootstrap.sql` added the permanent administrator bootstrap guard, encrypted one-time credentials, mandatory password change, and credential-free security audit events.
- `0010_abuse_identity.sql` added the guest identity registry and HMAC-only abuse event history.
- `0009_feedback_centre.sql` added Feedback Centre submissions, comments, labels, votes, history, revisions, and rate limits.
- `0008_appeals_preferences_stats.sql` added appeals, theme preferences, `user_roles`, and maintained platform statistics.
- `0007_phase2_profiles_security.sql` added multi-profile Bio tables, account/Bio avatars, hashed access grants, and item password versions.

See [migrations/README.md](migrations/README.md) for the full migration map and rollout/rollback policy.

## Documentation milestones

- Repository documentation index and frontend architecture section added under `docs/`.
- Public Documentation Centre content synchronized in English and Thai, including current FREE/MOD/ADMIN quotas, Dashboard routes, and implemented-versus-unavailable features.
- README rewritten as a project entry point with architecture, setup, configuration, migration, deployment, and testing references.

## Earlier highlights

The in-app changelog keeps the verified product history, including accounts and preferences, Short URLs, Text Sharing, Bio Pages, appeals, platform statistics, the Feedback Centre, and the Documentation Centre. Planned or unavailable features are listed there explicitly.
