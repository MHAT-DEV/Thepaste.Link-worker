# Administrator bootstrap

This document describes the initial Administrator lifecycle for thePaste.link.
There are no paid plans or billing in this system.

## Security model

- The Worker creates at most one initial administrator when no row in
  `user_roles` has role `admin`.
- Username and password are generated with `crypto.getRandomValues`:
  - username: `admin_` plus 10 lowercase hex characters;
  - password: 32 base64url characters from 24 random bytes.
- The password is stored only through the existing PBKDF2-SHA-256 password
  hashing implementation.
- The plaintext password is never stored in D1, logs, analytics, frontend code,
  or an ordinary API response.
- For one-time delivery, the credentials are encrypted with AES-256-GCM using a
  key derived from `ADMIN_BOOTSTRAP_SECRET`. The encrypted envelope lives in the
  single-row `admin_bootstrap` table and is destroyed after the first successful
  claim.
- `admin_bootstrap` is a permanent guard row. Deleting the administrator later
  does not cause the bootstrap to run again.
- The administrator receives `must_change_password = 1`.

## One-time setup

1. Generate a long random initialization secret, for example:

   ```powershell
   $bytes = New-Object byte[] 48
   [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
   [Convert]::ToBase64String($bytes)
   ```

2. Store it as a Worker secret. Do not put it in `wrangler.jsonc`, source code,
   or a committed file:

   ```powershell
   npx wrangler secret put ADMIN_BOOTSTRAP_SECRET
   ```

3. Apply migration `0011_admin_bootstrap.sql` to the target D1 database after
   explicit approval.

4. Deploy the Worker.

5. The first Worker-handled request initializes the administrator if none
   exists. Calling the claim endpoint also performs the initialization.

## One-time credential retrieval

Use HTTPS and the separate initialization secret:

```powershell
curl.exe -sS -X POST "https://thepaste.link/api/admin/bootstrap/claim" `
  -H "X-Admin-Bootstrap-Secret: $env:ADMIN_BOOTSTRAP_SECRET"
```

The `200` response contains `username`, `email`, `password`, and
`mustChangePassword: true`. It is sent with `Cache-Control: no-store`.

- Save the credentials in a password manager immediately.
- The endpoint never returns the password again.
- A second claim returns `410 ADMIN_BOOTSTRAP_ALREADY_CLAIMED`.
- A wrong secret returns `403`.
- After the claim, delete or rotate the bootstrap secret:

  ```powershell
  npx wrangler secret delete ADMIN_BOOTSTRAP_SECRET
  ```

Claim attempts are rate-limited per HMAC IP key.

## First login and mandatory password change

1. Sign in with the delivered username or email and initial password.
2. The login response includes `mustChangePassword: true`.
3. The SPA routes immediately to `/change-password`; the Worker also blocks
   every API except `/api/auth/me`, `/api/auth/logout`,
   `/api/auth/password`, `/api/auth/login`, `/api/admin/bootstrap/claim`, and
   `/api/health`.
4. The page shows a persistent warning and requires the current password plus a
   confirmed new password. Existing validation rules apply: 8-128 characters,
   at least one non-whitespace character, and different from the current
   password.
5. On success the Worker:
   - sets `must_change_password = 0`;
   - revokes every session, including the current one;
   - clears the session cookie;
   - records a credential-free `mandatory_password_changed` audit event.
6. Sign in again with the new password. The administrator can then use the
   unified dashboard's System Management section and existing reviewer/admin
   surfaces.

## Unified dashboard interface

- The standalone `/admin` dashboard was removed. `/admin` and `/admin/*` only
  redirect to `/dashboard/system`; the System Management route is protected by
  the dashboard's server-checked permission guard.
- `/dashboard/system` requires a signed-in administrator whose initial password
  has already been changed. It provides the existing bootstrap state, user/role
  management, audit log, and links to the existing feedback and account
  surfaces.
- `GET /api/admin/status` checks the `admin` role server-side and returns only
  bootstrap state and role status. It never returns credentials.
- `GET /api/admin/users` and `PATCH /api/admin/users/:id/membership` require the
  administrator session plus the centralized `users.read` and
  `users.manage_roles` permissions.
- `GET /api/admin/audit` requires `audit.read` and returns credential-free
  security audit metadata.
- Generated credentials are never rendered in the dashboard or frontend.

## Recovery

Recovery is out-of-band and requires Cloudflare account/D1 access. There is no
public privilege-escalation endpoint.

### Lost initialization secret before claiming

1. Confirm there is no other administrator:
   `SELECT user_id FROM user_roles WHERE role = 'admin';`
2. Confirm the pending admin has never completed the mandatory change:
   `SELECT must_change_password FROM users WHERE id = <pending user id>;`
3. With explicit operator approval, remove only the pending bootstrap user and
   guard row:

   ```sql
   DELETE FROM sessions WHERE user_id = <pending user id>;
   DELETE FROM user_roles WHERE user_id = <pending user id>;
   DELETE FROM users
     WHERE id = <pending user id> AND must_change_password = 1;
   DELETE FROM admin_bootstrap WHERE id = 1;
   ```

4. Store a new `ADMIN_BOOTSTRAP_SECRET`, then call the claim endpoint again.
   The next initialization creates a fresh random credential.

Never delete an administrator who has already changed the initial password,
owns data, or is the only working administrator. Use a normal role reassignment
or another working administrator instead.

### Secret rotated after initialization

If the envelope was encrypted with a lost secret, decryption fails safely with
`ADMIN_BOOTSTRAP_UNAVAILABLE`; the envelope is not consumed. Use the recovery
procedure above only after confirming no working administrator exists.

## Environment

See `.dev.vars.example`:

- `ADMIN_BOOTSTRAP_SECRET` - required for automatic initialization and one-time
  retrieval;
- `ABUSE_HMAC_SECRET` - optional but recommended for network abuse HMACs;
- `TURNSTILE_SECRET_KEY` - optional Turnstile verification.

Secrets belong in Wrangler secrets or local `.dev.vars`, never in committed
configuration.
