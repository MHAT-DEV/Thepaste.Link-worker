# Analytics and sharing

Two independent systems are documented together here because they touch the same pages:

- **Operational counters** (`platform_stats`, `short_links.click_count`): immediate, never delayed, never aggregated through analytics.
- **Delayed analytics** (`analytics_events`, `analytics_daily`, `analytics_rejections`): first-party historical statistics with a mandatory 24-hour cutoff.

## Non-negotiable rules

1. Every user-facing analytics query excludes events newer than `now - 24 hours`.
2. The cutoff is computed on the server. Clients may send `period`, `from`, and `to` only; any other parameter is ignored.
3. The cutoff is inclusive: `created_at <= cutoff`. An event exactly 24 hours old is included; one millisecond newer is not.
4. Event timestamps are UTC ISO-8601 strings. Presentation uses Asia/Bangkok (UTC+7, no DST).
5. Analytics failure never blocks redirects, content access, sharing, or homepage statistics.
6. No real-time transport exists: no WebSockets, Server-Sent Events, polling, live counters, or automatic refresh.

The shared contract lives in `src/shared/analytics.ts` (`resolveAnalyticsWindow`, types, validators, retention constants). The Worker implements it in `worker/analytics/`.

## Storage

`migrations/0013_analytics.sql` adds three tables:

| Table | Purpose |
|---|---|
| `analytics_events` | Append-only aggregate events with owner scope, daily-rotating visitor key, coarse dimensions, and a UTC timestamp. |
| `analytics_daily` | Long-term per-day/per-content aggregates written before raw events are pruned. |
| `analytics_rejections` | Per-day/per-reason counters for rejected collection attempts. No identifiers. |

Indexes cover the timestamp range, owner scope, content lookup, and day/visitor grouping. Payloads are fixed columns; there is no free-form JSON or content.

### What is stored

- `event_type`: `view` or `bio_link_click`.
- `content_type` and `content_id` (opaque item ID, never content).
- `bio_link_id` for clicks only.
- Exactly one of `owner_user_id` or `guest_key_hash` (the latter is already a SHA-256 hash).
- `visitor_key`: 64-hex HMAC pseudonym.
- `day_key`, `country` (optional 2-letter), `device`, `browser`, `os`, `referrer` host bucket, `created_at`.

### What is never stored

Raw IP addresses, user agents, cookies or tokens, full referrer URLs, page content, paste text, titles, passwords, session identifiers, or account details.

## Visitor identity

`deriveVisitorKey` hashes a seed with `ABUSE_HMAC_SECRET` (falling back to the existing development constant) and the UTC day key:

- Seed: the existing guest cookie token when present, otherwise the in-memory client address plus user agent.
- The day key rotates the identifier every UTC day, so cross-day linkage is not possible and unique counts are approximate (one count per visitor per day).
- The seed is never persisted.

No third-party cookie or fingerprinting is used.

## Event collection

| Surface | Event | Where |
|---|---|---|
| Short URL destination redirect (`/:code/go`) | `short_link` view | `worker/routes/redirect.ts`, scheduled with `ctx.waitUntil` after the redirect is ready |
| Public Text Share page API | `paste` view | `worker/routes/pastes.ts`, only public, non-owner views |
| Public Bio Page API | `bio` view | `worker/routes/bio.ts`, only non-owner, authorized views |
| Bio link click redirect | `bio_link_click` | `worker/routes/bio.ts` |

All writes are single prepared inserts wrapped in `recordAnalyticsEvent`, which catches and logs every failure. The Bio click endpoint is fixed-window rate limited and redirects only to the stored, re-validated destination.

Bot, crawler, prefetch, prerender, and non-GET requests are filtered where detectable (`worker/analytics/userAgent.ts`). Detection is explicitly best effort.

## Query path

`worker/analytics/query.ts` builds every report from the same resolved window:

- Presets `7d`, `30d`, `90d`: `[cutoff - N days, cutoff]`.
- Custom: Bangkok calendar dates converted to UTC, capped at 90 days, clamped to the cutoff.
- Today / this week / this month cards: Bangkok calendar starts anchored to the cutoff, never to live time.

Overview metrics: total views, approximate unique visitors, per-content-type views, Bio link clicks, the three calendar cards, Bangkok-day timeseries, device/browser/OS/country/referrer buckets, top content, and Bio performance. Per-item reports expose the same breakdowns for one authorized item.

Top-content labels are resolved with bounded `IN` queries. Administrator reports (`publicOnly`) omit non-public or password-protected content from ranked lists.

## Authorization

| Caller | Scope |
|---|---|
| Member | Events stored under their `owner_user_id` |
| Guest | Events stored under their cookie's `guest_key_hash` |
| Administrator | Platform-wide aggregates, only with `system.read` |

Per-item analytics verifies current ownership before querying. Guests are verified by their guest cookie; members by their session; administrators may inspect an item only through the platform permission. Cross-user requests return the normal 404 for that content type. Private titles are replaced with generic labels for administrator item views.

## Retention

Constants in `src/shared/analytics.ts`:

- Raw events: 92 days (a 90-day reporting window plus the 24-hour delay and margin).
- Daily aggregates: 730 days.
- Rejection counters: 180 days.

There is no Cron Trigger in this deployment, so `runAnalyticsMaintenanceIfDue` runs from analytics overview/admin requests at most once per day (a single `app_meta` marker). It atomically rolls raw events older than the raw window into `analytics_daily` (`MAX` merge, idempotent), deletes the raw rows, and prunes expired aggregates. The deployment adds no scheduled job; if an operator later wants a Cron Trigger, `wrangler.jsonc` must gain a `triggers.crons` entry and a `scheduled` handler, and that is a separate approved change.

## API

| Method | Path | Access |
|---|---|---|
| `GET` | `/api/analytics/overview?period=&from=&to=` | Session or guest cookie |
| `GET` | `/api/analytics/items/:contentType/:id?period=&from=&to=` | Owner, or administrator |
| `GET` | `/api/admin/analytics?period=&from=&to=` | `system.read` |
| `GET` | `/api/bio/click/:username/:clickToken` | Public page rules; redirects to the stored destination |

Unknown parameters cannot change the cutoff. Responses are `Cache-Control: no-store`.

## UI

- `/dashboard/analytics` (`DashboardAnalyticsPage`) for members and guests.
- `/dashboard/system/analytics` (`DashboardSystemAnalyticsPage`) for administrators.
- Per-item panels on link, text share, and Bio management surfaces.
- `/docs/features/analytics` and `/docs/features/sharing` for public help.

Charts are small dependency-free SVG/CSS components in `src/components/analytics/AnalyticsCharts.tsx`. Reports load on page entry and refresh only on explicit action.

## Sharing

`src/lib/share.ts` provides feature-detected Web Share support and URL-encoded fallback targets. `src/components/share/SharePanel.tsx` is reused by creation results, dashboard managers, and the Bio editor. It supports `link`, `paste`, and `bio` resources, copy link/text, and privacy notices.

Cancellation (`AbortError`) is a normal outcome: no copy, no error. Titles are omitted for private content. Canonical URLs come from the resource itself, never from request input.

Social preview metadata is applied by `src/lib/seo.ts` through attribute assignment (never HTML parsing). Public images come only from the first-party `/og-image.png`; restricted content receives generic `noindex` metadata. Because crawlers do not execute JavaScript, `/p/*` and `/u/*` also run through `worker/routes/pageMeta.ts`, which injects escaped Open Graph/X tags into the static shell for public content and generic `noindex` tags for everything else.

## Testing

- `test/analytics-unit.spec.ts`: cutoff arithmetic, inclusive boundary, custom clamping, timezone boundaries, UA/bot/referrer normalization.
- `test/analytics.spec.ts`: D1 integration for inclusion, uniform cutoff across metrics, override attempts, ownership/isolation, admin authorization, Bio clicks, unique approximation, retention, rejection, and failure isolation.
- `test/analytics-ui.spec.ts`: delayed labels, required cards, empty states, localization, and absence of polling/socket code.
- `test/sharing.spec.ts`: fallback encoding, native cancellation, resource types, and metadata privacy/injection.
- `test/platform-stats-ui.spec.ts` and `test/stats.spec.ts`: four homepage statistics, member counting rules, and independence from analytics.
