# Architecture overview

## System context

thePaste.link is one Cloudflare Worker and one React SPA backed by D1 and R2. There is no separate application server, database host, or object-storage service.

```mermaid
flowchart TB
  subgraph Edge[Cloudflare]
    CF[Zone: thepaste.link]
    SA[Static Assets: React SPA]
    W[Worker: API, redirects, SEO, discovery]
    D[(D1 thepaste-db)]
    R[(R2 thepaste-bucket)]
    CF --> SA
    CF --> W
    W --> D
    W --> R
  end
  U[Browser / crawler] --> CF
  SA -->|same-origin /api| W
```

## Request flow

`worker/index.ts` applies the request order:

1. **API** - `/api` and `/api/*` go to `handleApiRequest`, which dispatches auth, admin, links, preferences, Bio, pastes, appeals, feedback, public stats, and health. Unknown API paths return the JSON error envelope.
2. **SEO and discovery** - `/sitemap.xml`, `/robots.txt`, `/llms.txt`, and `/.well-known/ard.json`.
3. **Legacy compatibility** - `/message` and `/random`.
4. **Short links** - root-level `/:code`, `/:code/go`, and `/:code/unlock` after reserved-segment exclusion.
5. **Static/SPA fallback** - `env.ASSETS.fetch(request)` with the shared security headers applied.

Static Assets serve known SPA routes before the Worker because `wrangler.jsonc` uses `run_worker_first` as an allow-list with negative patterns. Unknown nested paths reach the Worker and then fall back to the SPA. See [ROUTING.md](ROUTING.md).

## Components

| Component | Responsibility |
|---|---|
| Worker HTTP layer (`worker/http/`) | Envelopes, problems, JSON validation, security headers, cookies |
| Domain services (`worker/auth`, `links`, `pastes`, `bio`, `feedback`, `appeals`, `abuse`, `admin`) | Validation, ownership, quotas, rate limits, persistence |
| Route handlers (`worker/routes/`) | Method/path dispatch and endpoint contracts |
| Shared contracts (`src/shared/`) | Types, limits, guards, permission catalog, routing list used by both sides |
| SPA (`src/`) | React UI, i18n, docs, API client, auth/theme contexts |
| Public content (`src/content/docs/`) | Bilingual Markdown help and metadata |

## Data model

The schema is at migration head **12** with 38 tables. Main domains:

- Accounts and security: `users`, `sessions`, `auth_rate_limits`, `user_roles`, `user_preferences`, `user_theme_preferences`, `access_grants`, `security_audit_events`, `admin_bootstrap`.
- Short links: `short_links`, `daily_link_quotas`.
- Text shares: `pastes`.
- Bio Pages: legacy `bio_pages`/`bio_links`, `guest_bio_pages`/`guest_bio_links`, `member_bio_pages`/`member_bio_links`, `bio_username_reservations`, `bio_avatar_daily_updates`.
- Feedback: `feedback`, `feedback_comments`, `feedback_labels`, `feedback_label_links`, `feedback_votes`, `feedback_status_history`, `feedback_revisions`, `feedback_rate_limits`.
- Appeals: `appeals`, `appeal_evidence`, `appeal_domain_verifications`, `appeal_status_history`, `appeal_decisions`, `appeal_rate_limits`.
- Abuse and statistics: `guest_identity_registry`, `abuse_events`, `platform_stats`.
- Metadata: `app_meta`.

Exact columns and relationships are mapped in [migrations/README.md](../migrations/README.md).

## Trust boundaries

- The browser is untrusted. The Worker enforces authentication, ownership, role permissions, CSRF, validation, quotas, and rate limits.
- Guest identity is a server-generated cookie; D1 stores only its SHA-256 hash. Network abuse signals are HMAC pseudonyms, never raw IPs.
- Public projections exclude private fields: no emails, owner hashes, password material, internal IDs in public Bio output, grant tokens, or moderation notes.
- Passwords are PBKDF2-SHA256 hashes. Access grants are opaque tokens stored as SHA-256 hashes with item scope and expiry.
- Secrets live only in Wrangler secrets or local `.dev.vars`; they are never in `src/shared` or the client bundle.

## Deployment topology

- `wrangler.jsonc` declares D1 `DB`, R2 `BUCKET`, and Static Assets `ASSETS`.
- `npm run build` produces `dist/worker` and `dist/client`; `.wrangler/deploy/config.json` redirects `wrangler deploy` to the generated Worker config.
- The Worker is deployed to the Cloudflare account; the `thepaste.link` zone routes traffic to it. Zone configuration is external to this repository.
- Worker versions provide atomic rollback. D1 migrations are expand-first and data-preserving, so the previous Worker remains compatible during rollout.

## Observability and failure handling

- Worker observability and source-map upload are enabled in `wrangler.jsonc`.
- Every API response carries `X-Request-Id`; errors are stable codes, not stack traces.
- Rate limits are D1 fixed-window counters (best effort under concurrency).
- Expired sessions and grants are swept lazily; expired links and pastes are treated as unavailable without destructive cleanup.
- A failed migration aborts rather than silently losing rows. Rollback is a Worker-version rollback or a D1 restore from backup, never table drops or row deletion.
