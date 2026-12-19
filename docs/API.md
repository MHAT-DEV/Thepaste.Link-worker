# API contract

All Worker API responses use one JSON envelope and always carry an `X-Request-Id` header plus `Cache-Control: no-store`.

> [!IMPORTANT]
> This reference describes the current Worker at D1 schema version 12. Sections labeled "Phase 1-4" are historical groupings kept for continuity; the later "Phase 2 API additions" and "Feature improvements" sections are authoritative when an earlier detail conflicts. Membership is always server-derived: Free Member (no role row), Moderator (`reviewer`), or Administrator (`admin`).

## Success

```json
{
  "ok": true,
  "data": {},
  "meta": { "requestId": "uuid" }
}
```

## Failure

```json
{
  "ok": false,
  "error": {
    "code": "STABLE_CODE",
    "params": { "optional": "values" },
    "issues": [{ "path": "field", "code": "VALIDATION_CODE", "params": {} }]
  },
  "meta": { "requestId": "uuid" }
}
```

Error codes are stable, language-neutral identifiers defined in `src/shared/api.ts`. The server never returns localized prose in `error`; the frontend translates codes using `src/i18n/apiErrors.ts` and `errors.api.*` locale keys.

## Server error codes

| Code | HTTP | Meaning |
|---|---|---|
| `API_NOT_FOUND` | 404 | Unknown `/api/*` route |
| `METHOD_NOT_ALLOWED` | 405 | Unsupported method; `Allow` header lists allowed methods |
| `INVALID_JSON` | 400 | Missing, empty, or malformed JSON body |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Body is not a JSON media type |
| `PAYLOAD_TOO_LARGE` | 413 | Body exceeds `maxBytes` (`params.maxBytes`) |
| `VALIDATION_FAILED` | 422 | Field issues returned in `error.issues` |
| `USERNAME_TAKEN` | 409 | Username already exists as an account username or reserved by a member/guest Bio page (case-insensitive) |
| `EMAIL_TAKEN` | 409 | Registration email already exists (case-insensitive) |
| `INVALID_CREDENTIALS` | 401 | Unknown account or wrong password on login |
| `CURRENT_PASSWORD_INCORRECT` | 400 | Current password did not match during password change |
| `UNAUTHENTICATED` | 401 | Rejected session (malformed, expired, or revoked) |
| `ACCOUNT_DISABLED` | 403 | Authenticated account is not active, or disabled account tried to log in |
| `CSRF_INVALID` | 403 | Missing, mismatched, or cross-origin CSRF protection failure |
| `RATE_LIMITED` | 429 | Too many attempts; `Retry-After` header and `params.retryAfter` (seconds) |
| `LINK_NOT_FOUND` | 404 | Short link does not exist or is not owned by the caller |
| `ALIAS_TAKEN` | 409 | Requested custom alias already exists |
| `DAILY_QUOTA_EXCEEDED` | 429 | Daily link creation quota reached; `Retry-After` header and `params` (`accountType`, `dailyLimit`, `used`, `remaining`, `quotaDate`, `resetAt`, `retryAfter`) |
| `BIO_NOT_FOUND` | 404 | Principal has no bio page (including claim with no guest page), or public username is unknown/unpublished/disabled/non-active |
| `BIO_LINK_NOT_FOUND` | 404 | Bio link does not exist or is not owned by the caller |
| `BIO_PAGE_EXISTS` | 409 | Principal already has a page on a legacy single-page route, or a guest claim conflicts with existing member data |
| `BIO_PAGE_LIMIT_REACHED` | 409 | Bio page cap reached for the tier (`params.limit` when finite) |
| `AVATAR_DAILY_LIMIT_REACHED` | 429 | Custom Bio avatar already updated today for that page (`params.resetAt`) |
| `PASTE_NOT_FOUND` | 404 | Text share missing or not visible to the caller |
| `PASTE_EXPIRED` | 410 | Text share has expired |
| `PASTE_TOO_LARGE` | 413 | Text share content exceeds the tier byte limit |
| `PASTE_GUEST_VISIBILITY_FORBIDDEN` | 403 | Guest tried to create or update a non-Unlisted text share |
| `PASSWORD_REQUIRED` | 401 | Password-protected item has no valid access grant |
| `INVALID_PASSWORD` | 401 | Unlock password did not match |
| `FORBIDDEN` | 403 | Authenticated principal lacks the required role or permission |
| `ADMIN_USER_NOT_FOUND` | 404 | Administrator user search target does not exist |
| `APPEAL_NOT_FOUND` | 404 | Appeal reference unknown or not visible |
| `APPEAL_INVALID_TRANSITION` | 409 | Requested appeal status transition is not allowed |
| `APPEAL_VERIFICATION_REQUIRED` | 409 | Domain ownership must be verified before this transition |
| `APPEAL_VERIFICATION_FAILED` | 422 | DNS TXT verification did not match |
| `APPEAL_CONFLICT` | 409 | Appeal state conflicts with the requested operation |
| `FEEDBACK_NOT_FOUND` | 404 | Feedback reference unknown or private to another viewer |
| `FEEDBACK_DUPLICATE` | 409 | Same identity, category, and normalized title within 24 hours (`params.reference`) |
| `FEEDBACK_COMMENT_NOT_FOUND` | 404 | Parent comment for a reply does not exist |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Initial administrator password must be changed before other API access |
| `ADMIN_BOOTSTRAP_UNAVAILABLE` | 503 | Bootstrap envelope cannot be decrypted or initialization is not configured |
| `ADMIN_BOOTSTRAP_ALREADY_CLAIMED` | 410 | One-time administrator credentials were already retrieved or an existing admin was preserved |
| `INTERNAL_ERROR` | 500 | Unhandled failure; details are logged with the request ID, never returned |

Client-only codes translated by the same table: `NETWORK_ERROR`, `INVALID_RESPONSE`, `UNKNOWN`.

Validation issue codes: `REQUIRED`, `TYPE`, `TOO_SHORT` (`params.min`), `TOO_LONG` (`params.max`), `PATTERN`, `INVALID_URL`, `UNSAFE_URL`, `RESERVED`, `MUST_BE_FUTURE`, `SAME_PASSWORD`, `PASSWORD_MISMATCH`, `UNSUPPORTED_THEME`, `UNSUPPORTED_COLOR`, `UNSUPPORTED_ICON`, `INVALID_IMAGE`, `LIMIT_REACHED` (`params.max`), and `OUT_OF_RANGE`. `PASSWORD_MISMATCH` is a client-side form issue; the server receives only a single `newPassword`.

## Shared helpers

- **Envelopes and type guards:** `src/shared/api.ts` (`isApiSuccess`, `isApiFailure`, `isHealthData`, `API_ERROR_CODES`, `CLIENT_ERROR_CODES`).
- **Auth contract:** `src/shared/auth.ts` (cookie names, CSRF header, session TTL, rate limits, input rules, `AuthUser`, `AuthSessionData`, normalization, and type guards).
- **Link contract:** `src/shared/links.ts` (quota config, Bangkok quota window, short-code/alias/URL rules, guest cookie name, rate limits, `ShortLinkData`, `LinkQuotaData`, guards); `src/shared/preferences.ts` (language preference shapes); `src/shared/routing.ts` (reserved root segments).
- **Responses:** `worker/http/response.ts` builds success/failure envelopes; `worker/http/problem.ts` defines `ApiProblem`, `methodNotAllowed`, and `validationProblem`.
- **Validation:** `worker/http/validation.ts` provides `readJsonBody` (JSON media type, 64 KiB default limit, `content-length` and byte-length checks), `ValidationCollector`, `requireObject`, `readStringField`, and `VALIDATION_CODES`. Auth payload parsing lives in `worker/auth/validation.ts`; link payload parsing lives in `worker/links/validation.ts`.
- **Bio contract:** `src/shared/bio.ts` (themes, curated palettes, icons, avatar MIME allow-list, limits, response types/guards, `getPublicBioApiPath`, `normalizePublicBioDestination`); Worker bio helpers live in `worker/bio/` (`validation`, `rateLimit`, `auth`, `avatar`, `service`) with routes in `worker/routes/bio.ts`.
- **Client:** `src/lib/api.ts` exposes `ApiClientError` (including `issues` and `params`), `normalizeApiError`, `fetchHealth`, auth helpers, link/quota helpers, language-preference helpers, and bio page/link/avatar/public helpers.

New endpoints should be added under `worker/routes/` and called only through `/api/*`; root-level single segments are the short-link namespace and must not be used for new API/UI routes. Full shortener details live in [LINKS.md](LINKS.md); full Link-in-Bio details live in [BIO.md](BIO.md).

## Phase 1 endpoint

### `GET /api/health`

Returns `200` with:

```json
{
  "ok": true,
  "data": {
    "status": "ok",
    "service": "thepaste-worker",
    "version": "0.1.0",
    "time": "2026-12-16T12:00:00.000Z"
  },
  "meta": { "requestId": "uuid" }
}
```

Other methods return `405` with `Allow: GET`.

## Phase 2 authentication endpoints

All auth responses use the same envelope and include `Set-Cookie` where noted. Responses never include `password_hash`, plaintext passwords, session tokens, or token hashes in JSON.

### Conventions

- **Session cookie:** `__Host-thepaste_session=<random token>; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax; Secure`. D1 stores only the SHA-256 hex digest of this token.
- **CSRF cookie:** `__Host-thepaste_csrf=<random token>; Path=/; Max-Age=604800; SameSite=Lax; Secure` (readable by JavaScript for the double-submit header, not `HttpOnly`).
- **CSRF requirement:** every `POST /api/auth/*` request must send the CSRF cookie and a matching `X-CSRF-Token` header. When `Origin` is present it must match the request origin; when `Sec-Fetch-Site` is present it must be `same-origin`. Failures return `403 CSRF_INVALID` before body parsing or account changes.
- **CSRF bootstrap:** `GET /api/auth/me` always ensures a CSRF cookie (even on `401`), so the browser client can bootstrap without storing tokens in `localStorage`.
- **Request body:** `Content-Type: application/json` required for `POST` requests; invalid JSON is `400`, unsupported media type is `415`, and payloads above 64 KiB are `413`.
- **Unsupported methods:** `405` with an `Allow` header.

### `POST /api/auth/register`

Creates an active account, hashes the password, starts a session, and returns `201`.

Request:

```json
{
  "username": "alice_01",
  "email": "alice@example.com",
  "password": "correct horse battery"
}
```

Rules: username 3–24 letters/numbers/underscores (normalized lowercase); email ≤254 chars and normalized lowercase; password 8–128 chars containing at least one non-whitespace character (not trimmed). Duplicate username or email returns `409` with `USERNAME_TAKEN` or `EMAIL_TAKEN`. Rate limit: 5 attempts per IP per 15-minute fixed window (counted after payload validation).

Response `201` (also sets session and CSRF cookies):

```json
{
  "ok": true,
  "data": {
    "user": {
      "id": "uuid",
      "username": "alice_01",
      "email": "alice@example.com",
      "status": "active",
      "emailVerifiedAt": null,
      "passwordChangedAt": null,
      "createdAt": "2026-12-16T12:00:00.000Z"
    },
    "expiresAt": "2026-12-23T12:00:00.000Z"
  },
  "meta": { "requestId": "uuid" }
}
```

### `POST /api/auth/login`

Request accepts a username or email in `identifier` (normalized lowercase/trimmed) plus `password`.

```json
{ "identifier": "alice", "password": "correct horse battery" }
```

Returns `200` with the same `AuthSessionData` shape as registration and sets fresh session and CSRF cookies. Unknown identifiers and wrong passwords both return `401 INVALID_CREDENTIALS`; missing accounts still perform equivalent PBKDF2 work. A valid password for a non-active account returns `403 ACCOUNT_DISABLED`. Rate limit: 10 attempts per 15-minute fixed window per IP, per normalized identifier, and per resolved account id.

### `POST /api/auth/logout`

Requires the CSRF token. Revokes the session matching the current session cookie if present and returns `200`.

```json
{ "ok": true, "data": { "loggedOut": true }, "meta": { "requestId": "uuid" } }
```

Sets a cleared session cookie (`Max-Age=0` and an expired `Expires` value) and a fresh CSRF cookie. Calling logout without an active session still succeeds idempotently.

### `GET /api/auth/me`

Returns the current session and user, and ensures a CSRF cookie if one is missing.

- No session cookie (anonymous visitor): `200` with `{ "authenticated": false, "user": null }`. A CSRF cookie is issued when missing.
- Active session: `200` with `{ "authenticated": true, "user": AuthUser, "expiresAt": string }`.
- Malformed, expired, or revoked session cookie: `401 UNAUTHENTICATED`; the session cookie is cleared and a CSRF cookie is issued when missing.
- Session belonging to a non-active account: `403 ACCOUNT_DISABLED` with the session cookie cleared and CSRF cookie ensured.

The frontend treats the explicit anonymous payload and `401 UNAUTHENTICATED` as the normal guest state. It never treats either as an authenticated session.

### `POST /api/auth/password`

Requires an active session and CSRF token.

```json
{ "currentPassword": "correct horse battery", "newPassword": "a brand new password" }
```

- Wrong current password: `400 CURRENT_PASSWORD_INCORRECT`.
- Invalid new password or new password equal to current: `422 VALIDATION_FAILED` with field issues (`SAME_PASSWORD` for equality).
- Success `200`: rehashes the new password with a fresh salt and updates `password_changed_at`.
  - Normal change: revokes all other sessions and keeps the current session active.
  - Mandatory initial-admin change (`mustChangePassword: true`): revokes every session including the current one, clears the session cookie, and requires a new login. `revokedOtherSessions` excludes the current session.

```json
{
  "ok": true,
  "data": { "passwordChanged": true, "revokedOtherSessions": 1 },
  "meta": { "requestId": "uuid" }
}
```

### Unauthenticated or unknown routes

- Unknown `/api/auth/*` paths fall through to `404 API_NOT_FOUND`.
- `GET /api/auth/me` with a non-`GET` method returns `405` with `Allow: GET`; the four `POST` endpoints return `405` with `Allow: POST` for other methods.
- `AuthUser` includes `mustChangePassword`. While it is true, every API path except login, me, logout, password change, health, and the bootstrap claim returns `403 PASSWORD_CHANGE_REQUIRED`.

### `POST /api/admin/bootstrap/claim`

One-time initial-administrator credential retrieval. Requires the separate `X-Admin-Bootstrap-Secret` header matching the deployment secret. Rate-limited per HMAC IP.

- Success `200`: `{ username, email, password, mustChangePassword: true }`, `Cache-Control: no-store`.
- Wrong or missing secret: `403 FORBIDDEN`.
- Credentials already claimed, or an existing administrator was preserved: `410 ADMIN_BOOTSTRAP_ALREADY_CLAIMED`.
- Envelope cannot be decrypted with the configured secret: `503 ADMIN_BOOTSTRAP_UNAVAILABLE`.

The password is returned once and is never stored in plaintext. See [ADMIN.md](ADMIN.md).

### `GET /api/admin/status`

Requires an active session whose user has the `admin` role and has completed any mandatory password change. Returns role and bootstrap booleans only, never credentials.

### `GET /api/admin/users?q=`

Administrator only (`users.read`). Searches username/email with a literal, case-insensitive match (max 100 characters) and returns at most 50 accounts with `id`, `username`, `email`, `membership`, `isSelf`, and `createdAt`. Role state is derived from `user_roles`; the client never supplies it.

### `PATCH /api/admin/users/:id/membership`

Administrator only (`users.manage_roles`) plus CSRF. Body: `{ "action": "promote" }` or `{ "action": "demote" }`. Any `role`/`membership` field is ignored. Self-changes and changes to an existing Administrator return `403 FORBIDDEN`; an unknown user returns `404 ADMIN_USER_NOT_FOUND`. Success returns `{ userId, membership, changed }`. Effective changes are recorded in `security_audit_events`.

### `GET /api/admin/audit`

Administrator only (`audit.read`). Returns up to 100 credential-free audit events with event type, actor/target usernames, bounded details, and timestamp.

## Phase 3 URL shortener endpoints

All link endpoints use the standard envelope, `Cache-Control: no-store`, and the `X-Request-Id` header.

### Conventions

- **Principal:** an active session resolves to a member; otherwise a valid `__Host-thepaste_guest` cookie resolves to a guest; otherwise a fresh guest token is issued with `Set-Cookie` (`__Host-thepaste_guest=<base64url>; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure`, no `Domain`). D1 stores only the token's SHA-256 hex hash.
- **CSRF:** `POST /api/links`, `PATCH /api/links/:id`, `DELETE /api/links/:id`, and `PUT /api/preferences/language` require the same CSRF cookie + `X-CSRF-Token` + Origin/Sec-Fetch-Site checks as auth mutations.
- **JSON body limit:** 16 KiB for link endpoints; JSON content type required.
- **Ownership:** every link read/write is scoped to the caller's principal; links belonging to another guest/member return `404 LINK_NOT_FOUND`.
- **Quota:** guests 5 creations/day, Free Members 10/day, Moderators 20/day, Administrators unlimited, resetting at `Asia/Bangkok` midnight (`17:00:00Z`). Failed creations, edits, disables, and deletes never consume quota; deletes never restore it.
- **Rate limits:** create 120 / 15 min and mutate 300 / 15 min per principal and per HMAC IP (existing `auth_rate_limits` storage; `429 RATE_LIMITED` with `Retry-After`).

### `GET /api/links/quota`

Returns the current principal's quota. Issues a guest cookie on first guest access.

```json
{
  "ok": true,
  "data": {
    "accountType": "guest",
    "membership": null,
    "dailyLimit": 5,
    "used": 2,
    "remaining": 3,
    "unlimited": false,
    "quotaDate": "2026-12-16",
    "resetAt": "2026-12-16T17:00:00.000Z"
  },
  "meta": { "requestId": "uuid" }
}
```

### `POST /api/links`

Request (optional `alias` 3–32 chars normalized lowercase; optional future ISO `expiresAt`):

```json
{ "url": "https://example.com/long/page", "alias": "my-link" }
```

Success `201` with `ShortLinkData`:

```json
{
  "id": "uuid",
  "code": "my-link",
  "shortUrl": "https://thepaste.link/my-link",
  "originalUrl": "https://example.com/long/page",
  "status": "active",
  "createdAt": "2026-12-16T12:00:00.000Z",
  "updatedAt": "2026-12-16T12:00:00.000Z",
  "expiresAt": null,
  "clickCount": 0
}
```

Validation failures return `422 VALIDATION_FAILED` with issues (`INVALID_URL`, `UNSAFE_URL`, `RESERVED`, `TOO_SHORT`, `TOO_LONG`, `PATTERN`, `MUST_BE_FUTURE`, …). Duplicate alias returns `409 ALIAS_TAKEN`. Quota exhaustion returns `429 DAILY_QUOTA_EXCEEDED` with `Retry-After` and `params.used`, `params.dailyLimit`, `params.resetAt`, etc.

### `GET /api/links`

Returns `{ "links": ShortLinkData[] }` ordered newest-first (default limit 100, max 200). Optional `?q=` searches code and destination as a literal case-insensitive substring (max 100 chars; `%`, `_`, `\` are treated literally).

### `GET /api/links/:id`

Returns one owned `ShortLinkData` or `404 LINK_NOT_FOUND`.

### `PATCH /api/links/:id`

Accepts any subset of:

```json
{ "url": "https://example.com/new", "status": "disabled", "expiresAt": null }
```

Returns updated `ShortLinkData`. Empty patch or invalid fields return `422 VALIDATION_FAILED`. Editing/toggling never consumes quota.

### `DELETE /api/links/:id`

Returns `{ "deleted": true, "id": "uuid" }`. Does not restore quota. Predicate is ownership-scoped; unknown or foreign ids return `404 LINK_NOT_FOUND`.

### `GET /api/preferences/language` and `PUT /api/preferences/language`

Member-only language preference stored in `user_preferences` separately from `AuthUser`.

- `GET` returns `{ "language": "en" | "th" | null }`; unauthenticated returns `401 UNAUTHENTICATED`.
- `PUT` requires CSRF and body `{ "language": "en" | "th" }`, upserts the preference, returns `{ "language": ... }`. Invalid values return `422 VALIDATION_FAILED`.
- Other methods return `405` with `Allow`.

### Root-level countdown and redirects

- `GET /:code` -> `200` HTML countdown page (guest 5 seconds, member 3 seconds server-side), no destination URL in HTML/JS/attributes, no `Location` header, no click increment. Headers include `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, and the strict self-only HTML CSP. Thai is the default; `?lang=en` selects English.
- `HEAD /:code` -> same `200`/`404` headers and empty body, no destination, no click write.
- `GET /:code/go` -> re-resolves/revalidates the active, unexpired, http/https destination, returns `302 Found` with `Location` and the same no-store/no-referrer/noindex headers, and increments `click_count` through the existing active-only counter (best effort).
- `HEAD /:code/go` -> plain `405` with `Allow: GET` (no destination, no increment).
- Unknown, deleted, disabled, expired, or unsafe stored destinations -> plain `text/plain` `404 Not Found` on both `/:code` and `/:code/go` (never the SPA shell).
- Non-GET/HEAD on `/:code` -> plain `405` with `Allow: GET, HEAD`.
- Reserved root segments and static asset paths are never resolved as short codes. `/:code/go` is Worker-first and never falls through to assets/SPA.

## Phase 4 Link-in-Bio endpoints

Full details, schema, avatar/R2 behavior, and frontend notes live in [BIO.md](BIO.md). All endpoints use the standard envelope and `Cache-Control: no-store`.

### Conventions

- **Management principals:** active member sessions take precedence; otherwise management uses the existing `__Host-thepaste_guest` cookie (minting one when needed). Guest ownership is stored only as the SHA-256 hash of that cookie in `guest_bio_pages`/`guest_bio_links`; client-supplied guest ids are ignored. Ownership is enforced in SQL for every read/write; foreign links return `404 BIO_LINK_NOT_FOUND` and a missing own page returns `404 BIO_NOT_FOUND`.
- **CSRF:** all management mutations require the CSRF cookie + `X-CSRF-Token` + Origin/Sec-Fetch-Site checks (`403 CSRF_INVALID` before body parsing).
- **JSON limit:** 16 KiB and `Content-Type: application/json` for page/link payloads; raw image body for avatar upload.
- **Validation:** http/https-only destinations (`UNSAFE_URL`/`INVALID_URL`), curated theme/colour/icon allow-lists, title 80 / description 280 / link title 80 / URL 2048 chars, max 10 links (`LIMIT_REACHED` with `params.max: 10`; legacy pages with more than 10 existing rows are listed/editable without truncation but cannot add links until below the limit), `sortOrder` integer in range (`OUT_OF_RANGE`).
- **Usernames:** member pages use the account username; guest page creation requires `username` (`3–24` lowercase `[a-z0-9_]`). `bio_username_reservations` plus DB uniqueness/triggers keep account usernames and Bio usernames globally collision-free under races (`409 USERNAME_TAKEN`).
- **Rate limits:** fixed-window `auth_rate_limits` per member/guest principal (`user:<id>` or `guest:<sha256>`) and HMAC IP: `bio_page` 120 / 15 min, `bio_link` 300 / 15 min, `bio_avatar` 30 / 15 min (`429 RATE_LIMITED` + `Retry-After`).

### Management endpoints

| Endpoint | Request / response |
|---|---|
| `GET /api/bio/me` | Returns own `BioPageData` or `404 BIO_NOT_FOUND` |
| `POST /api/bio` | `{ title, username? (required for guests), description?, theme?, background?, textColor?, accentColor? }` -> `201 BioPageData`; duplicate -> `409 BIO_PAGE_EXISTS`; username reserved -> `409 USERNAME_TAKEN` |
| `PATCH /api/bio` | Subset of page fields + `isPublished` -> updated `BioPageData`; empty patch -> `422` |
| `DELETE /api/bio` | Deletes page/links/avatar object and releases the page's own username reservation (never the account reservation) -> `{ deleted: true }` |
| `POST /api/bio/claim` | Explicit guest-to-member claim (requires active member session + owning guest cookie + CSRF; no new guest cookie minted and guest cookie never cleared); atomically preserves page id/username/links/order/avatar/publish state; `404 BIO_NOT_FOUND` when no guest page, `409 BIO_PAGE_EXISTS` when member already has a page, otherwise `200 BioPageData` |
| `GET /api/bio/links` | `{ links: BioLinkData[] }` ordered by `sortOrder` |
| `POST /api/bio/links` | `{ title, destinationUrl, icon?, isActive? }` -> `201 BioLinkData`; max 10 -> `422 VALIDATION_FAILED` issue `LIMIT_REACHED { max: 10 }` |
| `PATCH /api/bio/links/:id` | Subset of `{ title, destinationUrl, icon, isActive, sortOrder }` -> updated link; reorder atomically normalizes affected orders |
| `DELETE /api/bio/links/:id` | Deletes link and normalizes remaining orders -> `{ deleted: true, id }` |
| `GET /api/bio/me/avatar` | Own avatar bytes (`image/png|jpeg|webp`) for the current member/guest principal |
| `PUT /api/bio/avatar` | Raw image body, 2 MiB max, MIME by magic bytes; replaces and deletes old R2 object -> `BioPageData` |
| `DELETE /api/bio/avatar` | Removes avatar from page and R2 -> `BioPageData` |

`BioPageData` fields: `id`, `username`, `profileUrl`, `title`, `description`, `avatarUrl`, `theme`, `background`, `textColor`, `accentColor`, `isPublished`, `createdAt`, `updatedAt`. `BioLinkData` fields: `id`, `title`, `destinationUrl`, `icon`, `sortOrder`, `isActive`, `createdAt`, `updatedAt`.

### Public endpoints

- `GET /api/bio/:username` and `GET /api/bio/profile/:username` (collision-free form for usernames matching management segments `links`, `avatar`, `profile`, `me`, `claim`) return only `{ username, title, description, avatarUrl, theme { theme, background, textColor, accentColor }, links: [{ title, destinationUrl, icon, clickUrl }] }` for published member pages of active accounts or published guest pages. Unknown, malformed, unpublished, or disabled-account usernames return `404 BIO_NOT_FOUND`. Disabled links and unsafe stored destinations are excluded; `links` retains stored order and the UI shows the first 5 active links plus an accessible More toggle only when more than 5 exist. `clickUrl` is the first-party `/api/bio/click/:username/:linkId` path; the destination is re-validated server-side when it is used.
- `GET /api/bio/avatar/:username` serves the raster avatar of a published profile (member or guest) with the `image` security profile, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`; otherwise `404 BIO_NOT_FOUND`.
- `GET /api/bio/click/:username/:clickToken` records an aggregate Bio link click and `302` redirects to the stored, normalized destination. `clickToken` is an opaque, non-reversible 24-hex locator derived from the page and link; raw link IDs are never exposed. The endpoint never accepts a destination from the request, so it cannot become an open redirect. Inactive links, unpublished pages, invalid destinations, and pages whose password grant is missing return `404 BIO_LINK_NOT_FOUND` or `401 PASSWORD_REQUIRED`. The endpoint is fixed-window rate limited (120 per minute per client) and analytics failure never blocks the redirect.
- Public profile data never includes page/link IDs, `user_id`, timestamps, flags, email, password material, or session data.

## Limitations (API)

- No email verification, password recovery, MFA, or session-list endpoints: no email provider is configured, and the schema keeps `email_verified_at` ready for a later phase.
- Rate limiting is a D1 fixed-window counter; it is best-effort under concurrent writes and does not use a sliding window.
- Sessions expire after a fixed 7-day absolute TTL; there is no refresh-token rotation or idle timeout.
- Short-link click counts are best-effort increments on `GET /:code/go` (not unique visitors; reloads/tabs/repeated Continue clicks all count) and link lists have no pagination UI yet. The countdown hides the destination from the page/script but a determined visitor can still reach it; see [LINKS.md](LINKS.md).
- Bio avatars are stored as uploaded raster images (no server-side resizing/transcoding); bio pages are limited to 10 links (legacy >10 rows preserved, additions blocked) and curated colour palettes. See [BIO.md](BIO.md).

## Phase 2 API additions (multi-profile, avatars, passwords)

### Multi-profile Link-in-Bio (guest 1; member tiers: Free 5, Moderator 10, Administrator unlimited)

- `GET /api/bio/pages` — owner list `{ accountType, pages: BioPageData[], limit, used }`; `limit` is `null` for Administrators (unlimited).
- `POST /api/bio/pages` — create a page (`title`, optional `username`, `description`, theme colours, `avatarMode`, optional `password`). Member caps are Free 5, Moderator 10, Administrator unlimited; over-cap returns `409 BIO_PAGE_LIMIT_REACHED` with `params.limit` when finite. Guest second page returns `409 BIO_PAGE_EXISTS`; username conflicts return `409 USERNAME_TAKEN`. Every tier remains limited to 10 links per page.
- `GET/PATCH/DELETE /api/bio/pages/:id` — owner-scoped page read/update/delete. Update accepts `{ title, description, theme, background, textColor, accentColor, isPublished, avatarMode, password, clearPassword }`; `password` + `clearPassword: true` together return `422` with `CONFLICT`. Delete releases the username reservation and access grants only for that page.
- `GET/POST /api/bio/pages/:id/links`, `PATCH/DELETE /api/bio/pages/:id/links/:linkId` — owner-scoped links for that page, max 10 new links; existing legacy links remain readable/manageable.
- `GET/PUT/DELETE /api/bio/pages/:id/avatar` — owner-scoped avatar read/upload/remove. Successful custom uploads are limited to one per page per Asia/Bangkok calendar day (`429 AVATAR_DAILY_LIMIT_REACHED`, `params.resetAt`). Failed validation never consumes the allowance; changing `avatarMode` or the account avatar never consumes it.
- Legacy `/api/bio`, `/api/bio/me`, `/api/bio/links`, `/api/bio/links/:id`, `/api/bio/avatar`, `/api/bio/claim` remain supported and resolve the member's oldest page (or the guest's only page) for bookmark/client compatibility.
- `POST /api/bio/profile/:username/unlock` — verify a protected Bio page password and set the item-scoped 30-minute grant cookie. Other public bio responses for a protected page return `401 PASSWORD_REQUIRED` without title, description, avatar metadata, or links.

### Account avatar

- `GET|HEAD /api/auth/avatar` — serve the signed-in member's account avatar (`private, no-cache`; `404` when none).
- `PUT /api/auth/avatar` — replace the account avatar (CSRF required; PNG/JPEG/WebP signature-validated, max 2 MiB). Unlimited successful updates; never consumes a Bio avatar daily allowance.
- `DELETE /api/auth/avatar` — remove the account avatar and R2 object.
- `POST/GET /api/bio/pages/:id` accepts/returns `avatarMode: "account" | "custom"`. Account mode renders the current account avatar; custom mode keeps the page's own key.

### Password protection (Short URL, Paste, Link-in-Bio)

- Creation payloads for links, pastes, and Bio pages accept optional `password` (8–128 chars). Owner update payloads accept `password` (set/change) or `clearPassword: true` (remove).
- Owner list/read responses expose only `passwordProtected: boolean`; hashes and plaintext never appear in API responses. Passwords are stored as PBKDF2-SHA256 hashes with per-item salts and a monotonic `password_version`.
- `POST /:code/unlock` (form `password=...`, HTML flow) verifies a protected Short URL and issues the item-scoped grant cookie, then redirects to `/:code`. `GET/HEAD /:code` and `GET /:code/go` return `401` with a password gate and never reveal the destination, start the countdown, or increment clicks without a valid grant.
- `POST /api/pastes/:id/unlock` verifies a protected paste and sets its grant cookie; `GET /api/pastes/:id` returns `401 PASSWORD_REQUIRED` without content before authorization. Owner access is unaffected.
- `POST /api/bio/profile/:username/unlock` verifies a protected Bio page and sets its grant cookie; all public profile/avatar endpoints enforce the grant.
- Grants last 30 minutes (`Max-Age=1800`), use opaque 32-byte tokens stored only as SHA-256 hashes, are named/scoped per item, and are `HttpOnly; Secure; SameSite=Lax; Path=/`. Setting, changing, or removing a password increments `password_version` and revokes that item's grants immediately; other items' grants are unaffected.
- Failed unlock attempts are rate limited per IP+item (10 per 15 min) and per item (100 per hour) using D1 counters and return `429 RATE_LIMITED` (Short URL renders a localized 429 gate page). `PASSWORD_REQUIRED`, `INVALID_PASSWORD`, `BIO_PAGE_LIMIT_REACHED`, and `AVATAR_DAILY_LIMIT_REACHED` are structured error codes with Thai/English translations.

### Legacy compatibility

- `/links`, `/pastes`, `/dashboard/links`, `/dashboard/pastes`, `/dashboard/pages` still render their existing/updated managers; `/dashboard` is the unified overview with `/dashboard/analytics`, `/dashboard/usage`, `/dashboard/settings`, `/dashboard/security`, `/dashboard/feedback`, and permission-gated `/dashboard/moderation`, `/dashboard/reports`, `/dashboard/system`, `/dashboard/system/analytics`, `/dashboard/system/users`, `/dashboard/system/audit`.

## Feature improvements: preferences, public stats, appeals

### Theme and language preferences

- `GET/PUT /api/preferences/theme` — authenticated member preference `{ theme: 'light' | 'dark' | 'system' | null }`. PUT requires CSRF and validates one of `light`, `dark`, `system`; stored in `user_theme_preferences` (additive table). Guests keep theme locally in `localStorage`.
- `GET/PUT /api/preferences/language` — existing member language preference endpoint (`en`/`th`), used with the same CSRF rules. Browser detection follows `navigator.languages`/`navigator.language` and the `languagechange` event until a manual choice is saved; Thai is the fallback.
- Theme/Language sync components load a member's account preference after session lookup and persist manual selector changes. Guests keep local preferences only.

### Public platform statistics

- `GET /api/public/stats` — read-only, unauthenticated aggregate endpoint. Response fields are exactly:
  `{ short_urls_total, bio_profiles_total, paste_shares_total, registered_members_total, updated_at }`.
- The first three counts come from the single-row maintained `platform_stats` aggregate table updated by D1 triggers on eligible inserts/deletes (short links, all member/guest Bio pages, and pastes including public/unlisted/private). `registered_members_total` is `COUNT(*)` of `users` with `status = 'active'`; guest identities are not users, and deleted accounts have no row. No full-table scan runs per request. The endpoint returns `Cache-Control: public, max-age=30, stale-while-revalidate=60` and never exposes contents, identifiers, or private details.
- `/api/health` remains available for internal monitoring and automated checks; the public homepage shows four operational statistics cards instead of a user-facing System Status widget. These counters are independent of the delayed analytics system.

### Delayed analytics

First-party statistics with a mandatory server-side 24-hour cutoff (`created_at <= now - 24h`, inclusive). Clients send only `period` (`7d`, `30d`, `90d`, `custom`) and, for custom ranges, Bangkok calendar dates `from`/`to` (`YYYY-MM-DD`, maximum 90 days). Any other parameter is ignored; the cutoff cannot be requested or overridden.

- `GET /api/analytics/overview` — member or guest aggregate report. Member scope is the session's `owner_user_id`, guest scope is the hashed guest cookie. Returns `{ generatedAt, cutoff, latestEventAt, period, range { from, to, fromDay, toDay, timezone }, delayHours: 24, totals { views, uniqueVisitors, shortLinkViews, pasteViews, bioViews, bioLinkClicks, viewsToday, viewsThisWeek, viewsThisMonth }, timeseries, byContentType, devices, browsers, operatingSystems, countries, referrers, topContent, bioPerformance }`.
- `GET /api/analytics/items/:contentType/:id` (`short_link`, `paste`, `bio`) — owner-scoped item report with the same cutoff and breakdowns plus `bioLinks: [{ id, title, clicks }]` for Bio pages. Cross-owner requests return the content type's normal 404. Administrators with the session tier may inspect an item; private titles are replaced with generic labels.
- `GET /api/admin/analytics` — platform-wide report for `system.read`. Adds `storage { rawEvents, dailyRows, rejectionRows, estimatedBytes, oldestEventAt, newestEventAt, rawRetentionDays, dailyRetentionDays }` and `processing { acceptedEvents, rejectedEvents, rejectionsByReason }`. Ranked lists include public content only. This endpoint also runs the idempotent retention pass.
- No event-submission endpoint exists. Events are recorded by the Worker on Short URL destination redirects, public Text Share views, public Bio Page views, and Bio link clicks.
- Raw analytics events are retained 92 days (90-day reporting window plus the 24-hour delay and margin), daily aggregates 730 days, and rejection counters 180 days. Visitor identifiers are daily-rotating HMAC values; raw IP addresses, user agents, cookies, content, and full referrer URLs are never stored.

### Agent discovery resources

These are public Worker routes, not part of the JSON API envelope:

- `GET/HEAD /llms.txt` — UTF-8 Markdown guidance for AI agents, served as `text/plain; charset=utf-8` with a one-hour cache. Lists only public site/documentation resources and never private, unlisted, dashboard, administrative, or internal API routes.
- `GET/HEAD /.well-known/ard.json` — Agentic Resource Discovery manifest served as `application/json; charset=utf-8`. It contains `specVersion`, optional `host` metadata, and an `entries` array of ARD entries. The current entry advertises the public `llms.txt` agent guide with a `urn:air:` identifier, one `url`, and representative queries.
- Both routes support `GET`/`HEAD`; other methods return `405` with `Allow: GET, HEAD`. Unknown paths under `/.well-known/` or `/llms.txt/` return a plain `404`, not SPA HTML.
- `robots.txt` advertises the ARD manifest with `Agentmap:` and `index.html` advertises it with `<link rel="ard">`.

### Appeals and dispute resolution

Anonymous service-user submissions and domain-owner appeals use shared infrastructure (`appeals`, `appeal_evidence`, `appeal_domain_verifications`, `appeal_status_history`, `appeal_decisions`, `appeal_rate_limits`). Mutating JSON endpoints require the standard CSRF cookie/header and accept JSON only (no file uploads).

- `POST /api/appeals/user` — `{ category, explanation, subject?, contactEmail?, evidenceReferences?: string[] }`. Categories: `FALSE_POSITIVE`, `INCORRECT_SECURITY_WARNING`, `COUNTRY_POLICY_DECISION`, `OUTDATED_THREAT`, `ENFORCEMENT_DISPUTE` (case-insensitive normalized). Returns `201 { reference, status: 'SUBMITTED', createdAt }`. References are 32-character unguessable random tokens.
- `POST /api/appeals/domain-owner` — `{ domain, scopes: [{ type, value? }], explanation, contactEmail?, evidenceReferences?, category? }`. Scope types: `GLOBAL`, `COUNTRY` (ISO2), `POLICY_GROUP`, `RESOURCE_ENFORCEMENT`. Creates a `PENDING_VERIFICATION` appeal with a one-time DNS TXT challenge response `{ verification: { method: 'dns_txt', recordName, recordValue } }`; only the SHA-256 hash of the challenge value is stored. Contact email never verifies ownership.
- `POST /api/appeals/domain-owner/verify` — `{ reference }`. Rate-limited; performs server-side DNS TXT verification via Cloudflare DNS-over-HTTPS for `_thepaste-verify.<domain>`. On match, records verification and transitions `PENDING_VERIFICATION → UNDER_REVIEW`; mismatch returns `422 APPEAL_VERIFICATION_FAILED` without changing status. Evidence URLs are never fetched.
- `POST /api/appeals/status` — `{ reference }` public status lookup. Rate-limited per IP and returns only `reference`, `appealType`, `status`, `category`, timestamps, public status history, domain verification status/record name, and explicit decision fields. Explanation, contact email, evidence references, submitter IDs, challenge hashes, reviewer references, and moderation notes are never returned.
- `POST /api/appeals/withdraw` — `{ reference }`. Capability-based withdrawal from withdrawable statuses; records `WITHDRAWN` history; idempotent once withdrawn.
- Reviewer endpoints (require active session + explicit `user_roles` role `reviewer`/`admin`; ordinary members receive `403 FORBIDDEN`; administrative UI lives only inside the protected unified dashboard):
  - `GET /api/appeals/reviewer/:reference` — full private detail for authorized reviewers.
  - `POST /api/appeals/reviewer/:reference/transition` — `{ status, reason, decision? }`; validates workflow transitions, prevents self-review when the reviewer is the submitter, requires a domain verification for domain-owner `UNDER_REVIEW`/decisions, and records reviewer reference, reason, timestamp, and decision in one batch. Decision statuses (`ACCEPTED`, `PARTIALLY_ACCEPTED`, `REJECTED`) require a `decision` object with `decision`, `reason`, `affectedScopes` (subset of requested owner scopes), `countries`, `policies`, and explicit `enforcementChanges` covering each listed country/policy scope.
  - `POST /api/appeals/reviewer/:reference/verify-domain` — `{ reason }` documented manual domain verification fallback by an authorized reviewer (self-review blocked).
- Workflow states: `SUBMITTED → PENDING_VERIFICATION (owner) / UNDER_REVIEW → NEED_MORE_INFO → ACCEPTED | PARTIALLY_ACCEPTED | REJECTED → CLOSED`, plus `DUPLICATE` and `WITHDRAWN`. Every transition inserts `appeal_status_history` with actor type/reference, reviewer user id when applicable, reason, and timestamp.
- Submissions and decisions never automatically remove `BLOCK`, `HIGH_RISK`, `POLICY_BLOCK`, or `SUSPENDED`, never mutate unrelated classifications, and never trigger Google Web Risk requests.
- New structured error codes: `FORBIDDEN` (403), `APPEAL_NOT_FOUND` (404), `APPEAL_INVALID_TRANSITION` (409), `APPEAL_VERIFICATION_REQUIRED` (409), `APPEAL_VERIFICATION_FAILED` (422), `APPEAL_CONFLICT` (409).

## Feedback Centre API (migration 0009)

### Conventions

- **Identity and ownership:** member submissions use the active session; guest submissions use the existing hashed guest cookie (`__Host-thepaste_guest`, SHA-256 stored in D1). Client-supplied owner IDs, owner types, statuses, priorities, labels, and resolution summaries are ignored. Guests never receive member-only Dashboard APIs.
- **CSRF:** all mutations (`POST`, `PATCH`, `DELETE`) require the CSRF cookie + `X-CSRF-Token` plus Origin/Sec-Fetch-Site validation (`403 CSRF_INVALID` before body parsing).
- **JSON limit:** 128 KiB and `Content-Type: application/json`.
- **Rate limits:** fixed-window `feedback_rate_limits` per principal and HMAC IP: create 10/hour, edit 20/15 min, comment 30/15 min, vote 60/15 min, reviewer mutation 120/15 min (`429 RATE_LIMITED` + `Retry-After`).
- **Duplicate detection:** same submitter identity + category + normalized title within 24 hours returns `409 FEEDBACK_DUPLICATE` with `params.reference`.
- **Visibility:** public submissions are readable by anyone with the reference; private submissions return `404 FEEDBACK_NOT_FOUND` to everyone except the submitter and authorized reviewers. Public projections never include contact email, evidence URLs, browser/OS/device details, or submitter identity.
- **Evidence URLs:** validated as `http://`/`https://` only (max 10 URLs, 1000 chars each); the Worker never fetches them. Markdown is stored as text and rendered client-side with the existing safe Markdown renderer (raw HTML disabled, unsafe link schemes blocked).

### Public and owner endpoints

| Endpoint | Behavior |
|---|---|
| `GET /api/feedback` | Public list/search. Query: `q`, `category`, `status`, `priority`, `label`, `sort` (`newest`/`updated`/`discussed`), `page`, `pageSize` (default 20, max 50). Returns `{ items, page, pageSize, total, totalPages, sort }` with public summaries only. |
| `POST /api/feedback` | Create a submission (`201 FeedbackSubmissionResult`). Body: `title`, `category`, `description`, optional `reproductionSteps`, `expectedBehavior`, `actualBehavior`, `browserInfo`, `osInfo`, `deviceInfo`, `evidenceUrls`, `contactEmail`, `visibility` (`public`/`private`, defaults to `private`). Always starts `OPEN` / `NORMAL`. |
| `GET /api/feedback/mine` | Owner list (`accountType: guest | member | none`) scoped by session or guest cookie; supports `q`, `page`, `pageSize`. Includes the owner's private summaries with visibility. |
| `GET /api/feedback/:reference` | Public or owner/reviewer detail. Includes labels, comments/replies, safe status history, vote state, and resolution summary; private fields are included only for the submitter or reviewer. |
| `PATCH /api/feedback/:reference` | Owner edit of permitted content fields and visibility only. Protected moderation fields are ignored; original revisions are preserved in `feedback_revisions`; status/priority/labels are unchanged. |
| `POST /api/feedback/:reference/comments` | Add a comment or reply (`{ body, parentCommentId? }`, max 4000 chars). Public submissions accept guest/member comments; private submissions accept only submitter/reviewer comments. Returns `{ comment, commentCount }`. |
| `POST /api/feedback/:reference/vote` | Add a Helpful vote on a public submission; idempotent per member or guest identity. Returns `{ reference, helpfulCount, hasVoted }`. Voting never changes status or priority. |
| `DELETE /api/feedback/:reference/vote` | Remove the viewer's Helpful vote. |

### Reviewer endpoints

Authorized reviewer endpoints require an active session plus a `reviewer` or `admin` row in `user_roles`; roles are assigned out of band in D1. There are no seeded admin accounts. Moderation, reports, and system management surfaces live inside the protected unified dashboard, and several sections are explicitly marked unavailable.

| Endpoint | Behavior |
|---|---|
| `GET /api/feedback/reviewer/:reference` | Full private detail for authorized reviewers, including private contact/evidence/technical fields and internal history reasons. Ordinary members receive `403 FORBIDDEN`; anonymous requests receive `401`. |
| `POST /api/feedback/reviewer/:reference/transition` | Update `status`, `priority`, `labels`, `resolutionSummary`, and optional `reason`. Records `feedback_status_history`, appends the reason for reviewer detail, replaces label links, and preserves revisions. Statuses: `OPEN`, `UNDER_REVIEW`, `PLANNED`, `IN_PROGRESS`, `NEED_MORE_INFO`, `COMPLETED`, `REJECTED`, `DUPLICATE`, `CLOSED`; priorities: `LOW`, `NORMAL`, `HIGH`, `CRITICAL`. |

### Text Sharing format extension

The existing `/api/pastes` endpoints and stored `contentType` (`plain`/`code`/`markdown`) remain compatible. Text Sharing adds accepted `syntaxLanguage` values `config`, `log`, `terminal`, and `other` alongside existing languages so configuration files, JSON, XML, YAML, SQL, logs, terminal output, and other UTF-8 text share the existing visibility, expiry, password, ownership, and safe-rendering rules.

### Dashboard, guest management, and Bio creation modal

- All `/dashboard/*` SPA routes are protected by `ProtectedRoute`; `/bio/manage` is the separate guest Bio management route (authenticated members redirect to `/dashboard/pages`). The existing Bio APIs still enforce ownership server-side using sessions or the hashed guest cookie.
- Guests see a top-level `Management` menu with Short URL Management (`/links`), Text Sharing Management (`/pastes`), and Bio Page Management (`/bio/manage`). Authenticated members see Dashboard navigation and never the guest Management menu. `/dashboard/pages` remains member-only.
- Bio page creation is behind a `Create Bio Page` button that opens an accessible modal dialog (`role="dialog"`, `aria-modal`, Escape/cancel/close, focus management, validation/loading/error/success states); the creation form is not permanently displayed. Successful creation closes the modal and refreshes the page list.
