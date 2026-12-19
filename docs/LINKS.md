# URL shortener (Phase 3)

Phase 3 adds URL shortening for guests and signed-in members using the existing Worker, D1 database, Static Assets binding, React SPA, and i18n system. No new Cloudflare resources or paid services were added.

## Architecture

- **Shared contract** (`src/shared/links.ts`): quota limits, Asia/Bangkok quota window, short-code alphabet/length, alias and destination validation, rate limits, cookie name, response types, and type guards.
- **Reserved routes** (`src/shared/routing.ts`): root-level segments that may never be used as aliases/codes (`api`, `assets`, `login`, `register`, `change-password`, `dashboard`, `admin`, `links`, `pastes`, `appeal`, `bio`, `docs`, `feedback`, `p`, `u`, `message`, `random`, `test-bindings`). The same helper is used by validation and redirect routing.
- **Guest/member identity** (`worker/links/identity.ts`): active session → member; otherwise a valid guest cookie → guest; otherwise a fresh guest token is issued.
- **Code generation** (`worker/links/codes.ts`): 7-character lowercase base36 code generated with `crypto.getRandomValues` and rejection sampling to avoid modulo bias; generated-code collisions retry up to 8 times.
- **Payload validation** (`worker/links/validation.ts`): strict JSON shape, http/https-only destination normalization, alias pattern/length/reserved checks, optional future expiry.
- **Service** (`worker/links/service.ts`): D1 queries for create/list/get/update/delete/quota/redirect/click count, with ownership predicates on every read and write.
- **Routes** (`worker/routes/links.ts`, `worker/routes/redirect.ts`): `/api/links/*` endpoints and the root-level `GET/HEAD /:code` countdown + `GET /:code/go` redirect handler.
- **Frontend** (`src/components/links/*`, `src/pages/LinksPage.tsx`, `src/pages/DashboardLinksPage.tsx`): homepage shortener and quota indicator, `/links` manager for guests (and members), and `/dashboard/links` protected member manager.

## D1 migration `0003_short_links.sql`

Additive only; `0001_foundation.sql` and `0002_auth.sql` are untouched.

- `short_links`
  - `id TEXT PRIMARY KEY` (UUID), `code TEXT NOT NULL UNIQUE`
  - `original_url TEXT NOT NULL`
  - Polymorphic owner: `owner_type` in (`guest`, `member`), `owner_user_id` FK to `users(id) ON DELETE CASCADE`, `guest_key_hash TEXT`.
  - `CHECK` constraint requires exactly one owner representation (member id xor guest hash).
  - `status` in (`active`, `disabled`), `created_at`, `updated_at`, `expires_at`, `click_count >= 0`.
  - Indexes on owner user + created date, owner guest hash + created date, and `expires_at`.
- `daily_link_quotas`
  - Primary key `(quota_key, quota_date)`, where `quota_key` is `member:<userId>` or `guest:<guestKeyHash>` and `quota_date` is the Bangkok calendar date (`YYYY-MM-DD`).
  - `account_type`, `used_count >= 0`, `updated_at`, and `last_token` used to gate the atomic insert.
  - Index on `quota_date`.
- `user_preferences`
  - `user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE`, `language` in (`en`, `th`), `updated_at`.
- Updates `app_meta.schema_version` to `3`.

## Guest identity

- Cookie name: `__Host-thepaste_guest`.
- Value: 32 random bytes encoded as base64url (43 chars), generated server-side; client-supplied IDs in bodies/queries are ignored.
- Attributes: `Path=/`, `Max-Age=31536000` (1 year), `HttpOnly`, `SameSite=Lax`, `Secure`, no `Domain`.
- D1 stores only `SHA-256(token)` hex (`guest_key_hash`). Raw tokens are never persisted or logged.
- Guest identity is separate from `__Host-thepaste_session`. Signing in or registering does not move or merge guest links; a member request is resolved by session, and removing the session returns to the guest cookie's own links/quotas.
- No fingerprinting or full IP storage is used for link identity.

## Daily quota

- Configured centrally in `LINK_QUOTAS` plus the membership tier: guests `5/day`, Free Members `10/day`, Moderators `20/day`, Administrators unlimited.
- Applies only to successful new creations; failed validation, alias collisions, edits, disables, and deletes never consume quota, and deletes never restore quota.
- Quota day uses `Asia/Bangkok` (fixed UTC+7, no DST): resets at Thai midnight (`17:00:00Z`). Stored timestamps are UTC ISO strings; no server-local timezone is used.
- The role is read from `user_roles` on every request. A promotion or demotion changes the cap immediately for the same account and preserves existing links and usage.
- `GET /api/links/quota` returns:
  `accountType`, `membership`, `dailyLimit` (null when unlimited), `used`, `remaining` (null when unlimited), `unlimited`, `quotaDate`, `resetAt`.
- API rate limits, abuse detection, and request-size limits remain active for every tier, including Administrators.
- Over-limit creates return HTTP `429` with code `DAILY_QUOTA_EXCEEDED`, `Retry-After` header, and `params`: `accountType`, `dailyLimit`, `used`, `remaining` (0), `quotaDate`, `resetAt`, `retryAfter`.

### Atomic create/concurrency strategy

Each creation runs one D1 `batch()` containing three statements inside the same transaction:

1. `INSERT OR IGNORE` the quota row for `(quota_key, quota_date)` with `used_count = 0`.
2. Conditional `UPDATE daily_link_quotas SET used_count = used_count + 1, last_token = <uuid> WHERE ... AND used_count < dailyLimit AND NOT EXISTS (SELECT 1 FROM short_links WHERE code = ?)`.
3. Conditional `INSERT INTO short_links ... SELECT ... WHERE EXISTS (SELECT 1 FROM daily_link_quotas WHERE quota_key = ? AND quota_date = ? AND last_token = <uuid> AND used_count <= dailyLimit) AND NOT EXISTS (SELECT 1 FROM short_links WHERE code = ?)`.

The link insert only succeeds when its own update won the quota slot. If the alias/code already exists or the quota is full, the update does not run, `last_token` does not match, and the insert affects zero rows; quota is unchanged. Duplicate aliases are detected after the batch and return `409 ALIAS_TAKEN`; quota exhaustion returns `429 DAILY_QUOTA_EXCEEDED`. Because D1 serializes write transactions and `batch()` is atomic, parallel requests cannot exceed the limit or partially commit. If the insert fails for a generated-code collision, the loop retries with a new code without consuming quota.

## Redirects and analytics

- `GET /:code`: lookup by code; active and non-expired links return `200` HTML countdown page (guest 5 seconds, member 3 seconds, enforced server-side). The HTML never contains the destination URL (nor does `/countdown.js`) and has no `Location` header, no click increment, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, strict self-only CSP, and same-origin only assets. Default language is Thai; `?lang=en` (or `en-US`) selects English.
- `HEAD /:code`: same `200`/`404` status and headers with an empty body, no destination, no click write.
- `GET /:code/go`: re-resolves and revalidates the active/unexpired/http(s) link, increments `click_count` with the existing active-only counter (best effort; failure is logged but never blocks the redirect), then returns `302 Found` with `Location: <normalized http/https destination>` plus `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow`. A separate delayed-analytics event is scheduled with `ctx.waitUntil`; it never changes `click_count` and its failure never affects the redirect. See [ANALYTICS.md](ANALYTICS.md).
- `HEAD /:code/go` is `405` with `Allow: GET` (no destination, no increment). Non-GET/GET/HEAD methods on `/:code` return plain `405` with `Allow: GET, HEAD`.
- Disabled, expired, deleted, unknown, or invalid stored destinations return a plain `text/plain` `404 Not Found` on both `/:code` and `/:code/go` (never the SPA shell, never a redirect).
- Application/static paths (reserved root segments, dotted root files, nested paths) are not treated as short-code candidates; asset-first routing and SPA routes are preserved. `/:code/go` is matched before SPA fallback so it never falls through to assets.
- Counting is best-effort: reloads, separate tabs, and every successful `GET /:code/go` increment the existing counter. The countdown script uses a client-side single-flight guard only to avoid duplicate navigation in one page load; the final destination cannot be fully hidden from a determined visitor.
- Redirects do not use Worker `Response.redirect()` with unvalidated input; a `Response` with explicit headers is constructed.

## Management API

All endpoints use the shared envelope (`ok`, `data`/`error`, `meta.requestId`) and `Cache-Control: no-store`; state-changing requests require CSRF cookie + `X-CSRF-Token` like auth endpoints.

| Endpoint | Purpose |
|---|---|
| `GET /api/links/quota` | Current principal's daily quota and reset time |
| `POST /api/links` | Create link (`url`, optional `alias`, optional future `expiresAt`); `201` |
| `GET /api/links` | List owned links (newest first), optional `?q=` search over code/destination |
| `GET /api/links/:id` | Get one owned link |
| `PATCH /api/links/:id` | Edit `url`, `status` (`active`/`disabled`), or `expiresAt` (future ISO or `null`) |
| `DELETE /api/links/:id` | Delete owned link; does not restore quota |

Ownership is enforced in SQL for both guest (`owner_type = 'guest' AND guest_key_hash = ?`) and member (`owner_type = 'member' AND owner_user_id = ?`) principals. Cross-owner access returns `404 LINK_NOT_FOUND` rather than leaking existence.

## Security and abuse controls

- CSRF protection on `POST /api/links`, `PATCH /api/links/:id`, `DELETE /api/links/:id`, and `PUT /api/preferences/language`.
- Parameterized SQL for every query and bind; search uses SQLite `instr(lower(...), ?)` literal substring matching, so `%`, `_`, and `\` are not wildcards and the query avoids D1's 50-byte `LIKE` pattern limit.
- URL validation accepts only complete `http:`/`https:` URLs, rejects `javascript:`, `data:`, `file:`, `ftp:`, `mailto:`, `blob:`, malformed/empty hosts, and caps destination length at 2048 chars.
- Alias validation: 3–32 lowercase letters/digits/hyphen/underscore, must start/end alphanumeric, normalized lowercase, reserved-root rejection. Short-code namespace is unique via DB constraint.
- Request body limit: 16 KiB for link JSON; JSON content type required; validation errors return stable codes only.
- Fixed-window rate limits reuse `auth_rate_limits` through `enforceFixedWindowRateLimit`: create 120 / 15 min and mutate 300 / 15 min, keyed by principal quota key and an HMAC of `CF-Connecting-IP` (no raw IP stored for these counters).
- Error responses never include SQL, stack traces, guest hashes, session internals, or whether another owner's link exists.
- Response headers use the existing strict CSP/security header profiles (`api`, `plain`, `redirect`).

## Frontend

- **Language**: Thai is the default/fallback. A saved manual preference wins; otherwise the first supported browser language is used (`th-TH` → `th`, `en-US` → `en`). English remains fully supported; `<html lang>` updates.
- **Homepage shortener** (`ShortenForm`): destination URL, optional alias, client-side shared validation, loading/success/error states, copy-short-URL button, and quota indicator showing guest/member remaining/limit and reset time.
- **Guest manager** (`/links`): shows links owned by the current browser guest (or member if signed in), with search, copy, edit destination, enable/disable, delete confirmation, click count, creation date, expiry, and quota. A notice explains guest links are browser-bound and are not merged on login/register.
- **Member manager** (`/dashboard/links`, protected): same real API-backed management UI for the signed-in member; dashboard and header link to it.
- No hardcoded user-facing React copy; all strings live in `src/locales/en/common.json` and `src/locales/th/common.json` with key parity. User URLs/codes are never translated.

## Language preference API

- `GET /api/preferences/language` returns `{ language: 'en' | 'th' | null }` for the active member; `401` if unauthenticated.
- `PUT /api/preferences/language` requires CSRF and body `{ "language": "en" | "th" }`, upserts `user_preferences`, returns the stored value. Guests keep local storage only.
- On authentication, `LanguagePreferenceSync` loads the saved server preference and applies it (server preference wins when present). Changing the selector persists locally and syncs to the server for signed-in members.

## Known limitations

- Guest identity is cookie-bound; clearing cookies loses access to guest links (the links still exist hashed in D1 and continue to redirect; quota is keyed to the lost hash). There is no guest account recovery.
- No expiry management UI beyond displaying expiry; the API supports creating/updating `expiresAt` with a future ISO timestamp. Expired links are not deleted automatically.
- Click counts are best-effort increments on `GET /:code/go`; they are not unique visitors and may miss a click if the counter write fails. Reloads, tabs, and repeated Continue clicks all count.
- Quota resets are calendar-day based on fixed UTC+7 (no DST in Thailand); there is no per-plan custom quota.
- Rate limiting is a D1 fixed-window counter (best-effort under concurrent writes) and uses HMAC IPs for link endpoints.
- List returns up to 100 links by default (max 200), no pagination UI yet; search is a simple case-insensitive substring match over code and destination.
- No folders/team sharing/QR codes/advanced analytics, as scoped out for Phase 3.

## Phase 2 password protection

- Short URL creation/update accepts optional `password` (8–128 chars) and update also accepts `clearPassword: true`. Only `passwordProtected: boolean` is exposed in link responses; hashes are never returned and stored PBKDF2 hashes use per-item salts.
- Visitor flow: `GET /:code` returns an HTML password gate (`401`) until a valid item-scoped grant cookie exists; destination, countdown, and click counting stay hidden. `POST /:code/unlock` accepts the urlencoded form password, rate limits failed attempts (per IP+item and per item), and on success sets the 30-minute grant cookie and redirects `303` to `/:code`. `GET /:code/go` independently requires a valid, non-revoked, non-expired grant before redirecting; the countdown itself never increments clicks. `HEAD` keeps the same gate.
- Changing or removing the password increments `password_version`, revokes all grants for that link, and leaves other links' grants untouched. Grant cookies are named per item (`tp_grant_<itemType>_<itemId>`), `HttpOnly; Secure; SameSite=Lax; Path=/`.
- The link manager edit form can set/change/remove a password and shows a password badge; the homepage shortener has an optional password field. Existing creation quotas, expiry, status, and click semantics are unchanged.
