# Configuration and secrets

## Cloudflare bindings

Declared in `wrangler.jsonc`:

| Binding | Type | Resource | Used by |
|---|---|---|---|
| `DB` | D1 | `thepaste-db` (`d5b151ae-d16d-4799-bac6-a17ad426ea1e`) | All persistence |
| `BUCKET` | R2 | `thepaste-bucket` | Account and Bio avatars |
| `ASSETS` | Static Assets | Built client output | SPA fallback and static files |

`compatibility_date` is `2026-12-10` with `global_fetch_strictly_public`. Observability and `upload_source_maps` are enabled. Assets use `not_found_handling: single-page-application` and an explicit `run_worker_first` allow-list.

No `vars` are declared. Public constants such as `APP_ORIGIN` live in `src/shared/app.ts` and are compiled into both Worker and client.

## Worker secrets

Never commit values. Names only:

| Secret | Required | Purpose | Where documented |
|---|---|---|---|
| `ADMIN_BOOTSTRAP_SECRET` | Yes for administrator bootstrap | Encrypts one-time admin credentials and authenticates `POST /api/admin/bootstrap/claim` | [ADMIN.md](ADMIN.md) |
| `ABUSE_HMAC_SECRET` | Recommended | Keyed HMAC for IP/network abuse pseudonyms and daily-rotating analytics visitor keys; a development fallback exists when unset | [ABUSE.md](ABUSE.md), [ANALYTICS.md](ANALYTICS.md) |
| `TURNSTILE_SECRET_KEY` | Optional | Server-side Turnstile verification when a client token and site key exist | [ABUSE.md](ABUSE.md) |

Production:

```powershell
npx wrangler secret list
npx wrangler secret put ADMIN_BOOTSTRAP_SECRET
```

Local development uses `.dev.vars`, created from `.dev.vars.example` and ignored by Git. `.dev.vars*` is ignored except the example file.

## Rotating or recovering

- `ADMIN_BOOTSTRAP_SECRET` can be rotated only with the documented recovery procedure; a lost secret makes an unclaimed envelope undecryptable (`ADMIN_BOOTSTRAP_UNAVAILABLE`). See [ADMIN.md](ADMIN.md).
- `ABUSE_HMAC_SECRET` rotation changes future network pseudonyms. Historical rows remain unreadable as the same pseudonym, which weakens carryover history; rotate deliberately.
- `TURNSTILE_SECRET_KEY` can be removed to disable verification. Without it, Turnstile never passes and normal risk restrictions apply.

Never print, log, commit, screenshot, or paste secret values into documentation, issues, or chat.

## Local setup

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars
npx wrangler d1 migrations apply thepaste-db --local
npm run dev
```

After changing bindings, run `npx wrangler types`.

## Deployment

Deployment, binding changes, remote migrations, and secret changes require explicit approval.

```powershell
npm run build
npx wrangler deploy
```

`wrangler deploy` reads the generated configuration through `.wrangler/deploy/config.json`; the source configuration remains `wrangler.jsonc`.
