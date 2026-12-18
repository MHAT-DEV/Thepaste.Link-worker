# Authentication architecture

Phase 2 adds real member accounts on Cloudflare Workers using D1, Web Crypto, and HttpOnly cookies. Guests keep full access to future public short links, bio pages, and pastes; authentication only adds a member dashboard and account controls.

## Components

| Area | Files |
|---|---|
| Shared contract | `src/shared/auth.ts`, `src/shared/api.ts` |
| Crypto helpers | `worker/auth/tokens.ts`, `worker/auth/password.ts` |
| Cookies & CSRF | `worker/auth/cookies.ts`, `worker/auth/csrf.ts` |
| Data access | `worker/auth/users.ts`, `worker/auth/sessions.ts`, `worker/auth/rateLimit.ts` |
| Request validation | `worker/auth/validation.ts`, `worker/http/validation.ts` |
| Routes | `worker/routes/auth.ts`, `worker/routes/api.ts`, `worker/index.ts` |
| Browser client | `src/lib/api.ts`, `src/lib/auth.tsx`, `src/lib/authForm.ts` |
| UI | `src/pages/LoginPage.tsx`, `src/pages/RegisterPage.tsx`, `src/pages/DashboardPage.tsx`, `src/components/auth/*`, `src/components/SiteHeader.tsx` |
| Schema | `migrations/0002_auth.sql` |

## Password hashing

- Algorithm: PBKDF2-HMAC-SHA-256 via Web Crypto (`crypto.subtle.importKey` + `deriveBits`).
- Iterations: 100,000, the Workers production ceiling; higher counts throw `NotSupportedError` on Workers.
- Salt: 16 random bytes from `crypto.getRandomValues`; derived key: 32 bytes.
- Stored format: `pbkdf2_sha256$<iterations>$<salt-base64url>$<hash-base64url>`.
- Verification parses the stored parameters and compares derived bytes with a constant-time byte comparison (`timingSafeEqualBytes`).
- `needsPasswordRehash` detects hashes with a future/lower iteration count or invalid format; successful login rehashes when needed.
- Login with an unknown identifier verifies against a fixed dummy PBKDF2 hash so missing accounts do not return noticeably faster.
- Plaintext passwords are never logged, stored, or returned. `password_hash` is never included in API JSON.

## Sessions

- Session token: 32 random bytes encoded as base64url (43 chars), sent only in the `__Host-thepaste_session` cookie.
- D1 stores `sessions.token_hash = SHA-256 hex(token)`; the raw token is never stored in D1.
- Session TTL: 7 days absolute (`AUTH_SESSION_TTL_SECONDS`), stored as ISO `expires_at`.
- Validation joins `sessions` and `users`, checks `revoked_at IS NULL`, `expires_at > now`, and `users.status = 'active'`.
- Logout revokes the current session and clears the session cookie. A normal password change updates the hash and revokes every other session while keeping the current session. A mandatory initial-admin password change revokes every session, clears the current cookie, and requires a new login.
- Disabled accounts cannot log in; existing sessions for disabled accounts return `403 ACCOUNT_DISABLED` and have the session cookie cleared.

## Membership and permissions

`user_roles` remains the single role source: no row is a Free Member, `reviewer`
is the Moderator tier, and `admin` is the Administrator tier. `AuthUser.membership`
is derived server-side (`free`, `mod`, or `admin`) and is included in login and
session responses. `src/shared/permissions.ts` is the permission catalog; the
Worker checks it with the session's current database role on each request, and
the dashboard uses it only for visibility. Role changes take effect on the next
request without recreating the account.

Current tier permissions:

- **Free Member:** dashboard, link/paste/Bio read and manage, feedback read and submit.
- **Moderator (`reviewer`):** Free plus moderation read/review, threats read, abuse read, feedback manage.
- **Administrator (`admin`):** Moderator plus user read/role management/suspend, moderation manage, threats manage, abuse manage, ads read/manage, docs manage, system read/manage, audit read.

The Worker currently enforces a subset of the catalog directly: moderation review, system read, users read, users role management, and audit read. Other strings describe surface visibility and future capability; they do not create endpoints by themselves. Dashboard routes are `/dashboard/moderation`, `/dashboard/reports`, `/dashboard/system`, `/dashboard/system/users`, and `/dashboard/system/audit`.

Only Administrators can promote a user to Moderator or revoke that role through
`PATCH /api/admin/users/:id/membership`. The body carries an action
(`promote`/`demote`), never a role value. Self-changes and changes to existing
Administrator rows are rejected. Each change writes a credential-free
`security_audit_events` row with actor, target, old tier, new tier, and timestamp.

## Administrator bootstrap

The first Administrator can be initialized once with random credentials. The
password is PBKDF2-hashed, and one-time retrieval uses an AES-GCM envelope
protected by `ADMIN_BOOTSTRAP_SECRET`. Until `must_change_password` is cleared,
the Worker allows only identity, login, logout, health, bootstrap claim, and the
password-change endpoint. See [ADMIN.md](ADMIN.md).

## Cookies and CSRF

- `__Host-thepaste_session`: `Path=/; Max-Age=604800; HttpOnly; SameSite=Lax; Secure` — no `Domain` attribute, satisfying the `__Host-` prefix requirements.
- `__Host-thepaste_csrf`: same attributes except it is intentionally readable by JavaScript for the double-submit header (not `HttpOnly`).
- Every state-changing auth endpoint checks:
  1. CSRF cookie and `X-CSRF-Token` header both present and equal (constant-time string compare).
  2. If `Origin` is present, it equals the request origin.
  3. If `Sec-Fetch-Site` is present, it equals `same-origin`.
- `GET /api/auth/me` always ensures a CSRF cookie (on the anonymous `200` response and on rejected-session responses), so the SPA bootstraps the double-submit token over a safe GET without `localStorage`.
- Login, registration, and logout rotate the CSRF token; no auth token is ever written to `localStorage`.

## Rate limiting

- D1 table `auth_rate_limits` stores fixed-window counters keyed by action and subject.
- Registration: 5 attempts per IP per 15 minutes (`CF-Connecting-IP`; local fallback key `unknown`).
- Login: 10 attempts per 15 minutes per IP, per normalized identifier hash, and per resolved account id so alternating between username and email cannot bypass the per-account limit.
- Over-limit requests return `429 RATE_LIMITED` with `Retry-After` and `error.params.retryAfter`; the window does not extend on rejection.
- Login rate checks run before password hashing; registration checks run after payload validation and before duplicate lookups/hashing.

## Database migration

`migrations/0002_auth.sql` is additive only. The current schema head is version 12; this section describes the original auth tables.

- `users`: UUID `id` primary key, unique normalized `username` and `email`, `password_hash`, `status` (`active`/`disabled`/`pending`), nullable `email_verified_at`, `password_changed_at`, `last_login_at`, `created_at`, `updated_at`.
- `sessions`: UUID `id`, `user_id` foreign key with `ON DELETE CASCADE`, unique `token_hash`, `created_at`, `expires_at`, `revoked_at`.
- Indexes on `users(status)`, `sessions(user_id)`, `sessions(expires_at)`, `sessions(revoked_at)`, and `auth_rate_limits(updated_at)`.
- `app_meta.schema_version` is updated to `2`.

## Frontend

- `AuthProvider` calls `GET /api/auth/me` on load and exposes `loading`, `guest`, `authenticated`, and `error` states; the explicit anonymous `200` payload and `401` for a rejected session are both treated as guest.
- `/login` and `/register` use shared auth field components with inline translated validation, loading labels, error/success banners, and accessible show/hide password toggles.
- `/dashboard` is wrapped in `ProtectedRoute`; guests are redirected to `/login` with a safe local `from` path, and after login return to that local path only.
- `SiteHeader` shows guest login/register links or the signed-in `@username` dashboard link, sign-out button, and error message.
- All auth copy, validation messages, status labels, and API errors live in `src/locales/en/common.json` and `src/locales/th/common.json`; `src/i18n/apiErrors.ts` maps stable error codes and validation codes to keys.

## Email verification and password recovery

No email provider is configured in this phase. Email verification and password recovery are intentionally **not implemented** — no fake emails or reset links are shown. The schema includes `users.email_verified_at`, and the dashboard explains that verification and recovery need an email provider that is not configured yet. Adding a provider later requires: an email sending binding/service, verification/recovery token tables with hashed single-use tokens and expiry, rate-limited request endpoints, and translated account flows.

## Known limitations

- No email verification, password recovery, MFA, or session management list yet.
- Fixed-window D1 rate limiting is best-effort and enables an attacker to temporarily lock a known account after repeated failures (bounded by the 15-minute window).
- Sessions use fixed 7-day absolute expiry with no renewal or idle timeout.
- Secure `__Host-` cookies require HTTPS or a browser loopback exception (Chromium treats `http://127.0.0.1` as secure for cookies); plain HTTP non-loopback origins will not store them.
- `pruneStaleSessions` provides bounded cleanup for expired/revoked rows but is not yet scheduled from a cron trigger.

## Phase 3 interactions with authentication

- Guest short-link identity uses a separate `__Host-thepaste_guest` cookie and hashed `guest_key_hash`; it is independent of the session token and is never merged into a member account on login or registration. Active sessions take precedence for link ownership and member quota.
- `user_preferences` stores a member's language preference (`en`/`th`) through `GET/PUT /api/preferences/language`. The frontend syncs this preference after authentication and updates it from the language selector.
- Link mutations reuse the same CSRF double-submit + Origin/Sec-Fetch-Site validation as auth mutations. No authentication rule or existing session/CSRF behavior was changed for Phase 3.
