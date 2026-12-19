# Security model and feature-improvement safeguards

This document supplements `docs/AUTH.md` and `docs/API.md` with the security
model for Phase 2 password protection and the feature-improvement release
(appeals, preferences, public statistics, guest management navigation).

## Authentication, CSRF, and ownership

- Sessions and CSRF remain unchanged: session cookie is `HttpOnly; Secure;
  SameSite=Lax`, and mutating API calls validate the double-submit CSRF cookie
  plus `X-CSRF-Token` header.
- Guests are identified only by the hashed guest cookie (`guest_key_hash`).
  Member-only APIs require an active session; guest Bio/Short URL/Paste APIs
  remain scoped to the hashed guest identity.
- `/dashboard/*` SPA routes are wrapped in `ProtectedRoute` and require an
  authenticated member. `/bio/manage` is guest-accessible and redirects
  authenticated members to `/dashboard/pages`. Hiding navigation is not the
  security boundary: APIs still enforce ownership and authentication
  server-side.
- Public Bio URLs `/u/:username` and public Paste views remain client-facing
  routes whose data comes from server-checked APIs.

## Preferences

- Guest language/theme choices are stored locally in `localStorage` under
  `thepaste:language` and `thepaste:theme`.
- Authenticated preferences use `/api/preferences/language` and
  `/api/preferences/theme` with active-session and CSRF checks. Theme values
  are allow-listed (`light`, `dark`, `system`); language values are
  allow-listed (`en`, `th`).
- `public/theme-init.js` applies the stored/system theme before paint to avoid
  FOUC. `index.html` inlines it at build time (the file remains for Worker
  redirect pages), authorized by its CSP hash. Automatic browser language
  detection never overwrites a saved manual preference; manual choices persist
  across sessions.

## Public platform statistics

- `GET /api/public/stats` reads only the single `platform_stats` aggregate row
  maintained by D1 triggers on eligible inserts/deletes. It performs no
  full-table scan and returns only four aggregate fields: `short_urls_total`,
  `bio_profiles_total`, `paste_shares_total`, and `updated_at`.
- The response has cache headers (`public, max-age=30,
  stale-while-revalidate=60`) and never includes paste content, emails,
  usernames, URLs, codes, or internal IDs.
- `/api/health` is preserved for internal monitoring/automated checks; the
  homepage System Status widget was removed.

## Appeals and dispute resolution

### Submission and privacy

- Anonymous service-user appeals are accepted through JSON-only
  `POST /api/appeals/user` with CSRF protection and per-IP rate limiting.
  Domain-owner appeals use `POST /api/appeals/domain-owner`.
- References are generated from 24 random bytes (base64url, at least 32
  characters) and are treated as capability tokens for status lookup and
  withdrawal. Lookup is POST-only so references are not placed in query
  strings or URL history.
- Evidence is stored as validated text/http(s) references only. File uploads
  are rejected by the JSON-only endpoint; evidence URLs are never fetched.
- Public status lookup never returns explanation, contact email, evidence,
  submitter IDs, verification challenge hashes, reviewer references, or
  moderation history reasons. Only statuses, timestamps, category/type,
  domain verification status/record name, and the explicit decision fields
  are exposed.
- Status lookup and submissions are rate-limited through dedicated D1
  counters (`appeal_rate_limits`) with fixed windows. Unknown references
  return the same structured `APPEAL_NOT_FOUND` response; there is no public
  listing endpoint, preventing enumeration.

### Domain verification

- Domain-owner appeals require proof of ownership/authorization. Submission
  creates a `pending` `appeal_domain_verifications` row with a DNS TXT
  challenge record name (`_thepaste-verify.<domain>`) and only a SHA-256 hash
  of the challenge value. The raw challenge value is returned once in the
  creation response.
- Verification (`POST /api/appeals/domain-owner/verify`) performs a server-side
  DNS TXT lookup through Cloudflare DNS-over-HTTPS. Contact email matching the
  domain is never accepted as proof. A mismatch returns a structured failure
  and leaves the appeal `PENDING_VERIFICATION`.
- Authorized reviewers may use the documented manual verification fallback
  (`POST /api/appeals/reviewer/:reference/verify-domain`) with a recorded
  reason and reviewer identity. Both paths advance the appeal to
  `UNDER_REVIEW` and write audit history.
- Unverified claimants cannot transition an owner appeal into review or obtain
  a decision; no endpoint allows a claimant to modify threat/enforcement
  records.

### Reviewer authorization and audit

- Reviewer endpoints require an active session whose user has an explicit
  `reviewer` or `admin` row in `user_roles`. Roles are assigned out-of-band;
  there is no self-service role endpoint. The `/admin` dashboard is
  role-checked by the Worker and exposes no credentials. Normal members receive
  `403 FORBIDDEN`.
- The first administrator may be bootstrapped once with random credentials,
  PBKDF2 storage, and an AES-GCM one-time envelope retrieved only with a
  separate `ADMIN_BOOTSTRAP_SECRET`. `admin_bootstrap` is a permanent guard row:
  deleting the administrator or redeploying never recreates the credential.
  See [ADMIN.md](ADMIN.md).
- An initial administrator has `must_change_password = 1`. Until it changes the
  password, the Worker allows only me/logout/password (plus login, health, and
  the secret-authenticated bootstrap claim). The change revokes every session,
  clears the session cookie, records a credential-free audit event, and
  requires a new login.
- Membership is server-derived from `user_roles`: no row = Free Member,
  `reviewer` = Moderator, `admin` = Administrator. `src/shared/permissions.ts`
  is the single permission catalog. Protected Worker routes call
  `requirePermission`, which reads the session and current D1 role; frontend
  navigation is never authoritative.
- Moderator and Administrator quotas are role-based. Administrator unlimited
  quotas do not bypass authentication, API rate limits, abuse detection,
  CSRF, or request-size limits.
- Role management is Administrator-only, CSRF-protected, and rejects
  self-changes and changes to existing Administrator rows. The request body
  carries an action, never a role value. Every effective change writes actor,
  target, old tier, new tier, and timestamp to `security_audit_events`.
- Self-review is blocked: if the reviewer's user id matches the appeal's
  submitter user id, transitions and manual domain verification return
  `403 FORBIDDEN`.
- Every transition is recorded in `appeal_status_history` with from/to status,
  actor type, reviewer user id when applicable, reviewer reference snapshot,
  reason, and timestamp. Decisions are recorded in `appeal_decisions` with
  reviewer id/reference snapshot, reason, affected scopes, countries, policies,
  and enforcement changes.
- Domain-owner decisions are scope-isolated: affected scopes must be a subset
  of the requested scopes, and listed countries/policies must be covered by
  explicit affected scopes.
- Appeals never automatically alter `BLOCK`, `HIGH_RISK`, `POLICY_BLOCK`, or
  `SUSPENDED` enforcement, never mutate unrelated Global/Country/Policy
  classifications, and never trigger Google Web Risk requests. Decisions are
  audit records with explicit enforcement-change descriptions only.

## Password protection (Phase 2, retained)

- Passwords are stored as PBKDF2-SHA256 hashes with per-item salts and a
  monotonic `password_version`; plaintext passwords never enter URLs, query
  strings, or responses.
- Access grants are opaque 32-byte tokens stored only as SHA-256 hashes,
  scoped to one item, valid for 30 minutes, and revoked immediately by
  password changes/removals. Cookies are `HttpOnly; Secure; SameSite=Lax`.
- Failed unlock attempts are rate-limited per IP+item and per item; protected
  content/destination/metadata is never returned before authorization.

## Content Security Policy, Trusted Types, and anonymous sessions

- HTML and static asset responses keep `script-src 'self'`. Cloudflare Web
  Analytics injects its official beacon at the edge on this zone, so the only
  extra element allowance is
  `script-src-elem 'self' https://static.cloudflareinsights.com` with
  `connect-src 'self' https://cloudflareinsights.com` for the RUM endpoint. A
  single `'sha256-…'` source authorizes the pre-paint theme initializer that
  `index.html` inlines at build time; no `unsafe-inline`, `unsafe-eval`, or
  wildcard hosts are allowed.
- The HTML CSP also sends `require-trusted-types-for 'script'` with
  `trusted-types thepaste-jsonld`. That single policy creates the text for
  non-executable `application/ld+json` metadata elements and rejects input that
  is not valid JSON-LD. There is no default policy: Markdown and docs are parsed
  into React elements, never into `innerHTML`, and the Bio and paste editors use
  controlled form fields. Any future HTML sink must ship with a narrowly scoped
  policy and a sanitizer, not a pass-through policy.
- `GET /api/auth/me` returns `200` with
  `{ "authenticated": false, "user": null }` when no session cookie exists.
  A malformed, expired, or revoked session cookie still returns
  `401 UNAUTHENTICATED` and is cleared. The client treats both as a normal guest
  state and does not log them as application errors; 403, 500, malformed
  responses, and network failures still surface.

## HSTS rollout

- Current policy: `Strict-Transport-Security: max-age=31536000` on every
  response, without `includeSubDomains` or `preload`.
- Stage 2, only after a complete inventory and HTTPS proof for every
  `*.thepaste.link` host: `max-age=31536000; includeSubDomains`.
- Stage 3, only with explicit owner approval and verified preload
  eligibility: `max-age=63072000; includeSubDomains; preload`, then submission
  to the preload list.
- Prerequisites: no HTTP-only subdomain services, every subdomain keeps a valid
  certificate, the Cloudflare zone does not emit a second HSTS header, and the
  domain owner accepts the long-lived browser commitment. The current
  wildcard certificate covers `*.thepaste.link`, but certificate coverage is not
  proof that every subdomain is HTTPS-only.
