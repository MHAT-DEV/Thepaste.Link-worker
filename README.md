# thePaste.link

thePaste.link is a Cloudflare-native sharing workspace with three tools in one product:

- **Short URLs** - compact links with optional aliases, expiry, password protection, a countdown interstitial, and best-effort click counts.
- **Text Sharing** - UTF-8 text, code, structured data, logs, terminal output, and Markdown with visibility, expiry, and password controls.
- **Bio Pages** - public profile pages at `/u/:username` with links, themes, avatars, publishing, password protection, and guest-to-member claiming.

The product also includes member accounts, a unified Dashboard, a Feedback Centre, an appeals workflow, a bilingual Documentation Centre, and role-based moderation and system management.

Production: <https://thepaste.link> · Documentation: <https://thepaste.link/docs>

![thePaste.link workspace flow](public/docs/workflow.svg)

## Technology stack

| Layer | Technology |
|---|---|
| Runtime | Cloudflare Workers |
| Frontend | React 19, TypeScript, Vite 8, React Router 8 |
| Styling | Tailwind CSS v4 with a token-based design system |
| Localization | i18next / react-i18next (Thai default, English supported) |
| Data | Cloudflare D1 (SQLite) |
| Object storage | Cloudflare R2 (avatars) |
| Static delivery | Cloudflare Workers Static Assets |
| Markdown | markdown-it with raw HTML disabled |
| Tests | Vitest with the Cloudflare Vitest plugin |
| Deployment | Wrangler 4 |

## Architecture

```mermaid
flowchart LR
  U[Browser / crawler] --> CF[Cloudflare edge]
  CF -->|SPA routes and assets| A[Static Assets: React 19 SPA]
  CF -->|"/api/*, /:code, SEO and discovery"| W[Cloudflare Worker]
  W --> D[(D1: thepaste-db)]
  W --> R[(R2: thepaste-bucket)]
  A -->|JSON API calls| W
```

- `worker/` contains the Worker entry point, HTTP helpers, domain services, and route handlers.
- `src/` contains the React SPA, shared contracts, i18n resources, styles, and public documentation content.
- `migrations/` contains the numbered D1 migrations. The current head is `0013_analytics.sql` (schema version 13).
- `test/` contains Worker, database, API, UI, routing, security, SEO, and documentation tests.
- `docs/` contains internal engineering documentation. Public help content lives in `src/content/docs/{en,th}/`.
- `public/` contains static assets, `_headers`, and the pre-paint theme initializer.

Routing is split deliberately: SPA routes are served asset-first, while `/api/*`, root-level short codes, sitemap/robots, agent discovery, and other Worker-owned paths run through the Worker. See [docs/ROUTING.md](docs/ROUTING.md).

## Features

| Area | Implemented today |
|---|---|
| Short URLs | Guest/member ownership, custom aliases, expiry, pause/activate, password gates with 30-minute grants, countdown interstitials, click counts |
| Text Sharing | Formats: Plain, Formatted, Code, Config, JSON, XML, YAML, Markdown, Log, Terminal, SQL, Other UTF-8; Public/Unlisted/Private for members; expiry; password protection; safe rendering |
| Bio Pages | Multiple pages per tier, 10 links per page (first 5 plus More publicly), themes, account or custom avatars, publish state, passwords, guest claim |
| Accounts | Registration, login/logout, 7-day sessions, password change, account avatar, language and theme sync |
| Dashboard | Overview, Analytics (delayed statistics), Links, Text Shares, Bio Pages, Usage, Settings, Security, Feedback; Moderation, Reports, and System sections for authorized roles |
| Sharing | Universal Share action with native Web Share, copy link/text, and social/email fallbacks; canonical URLs; privacy-safe Open Graph and X/Twitter preview metadata |
| Analytics | First-party delayed statistics (strict 24-hour server cutoff), per-item reports, administrator platform analytics, daily aggregates, retention, and privacy-preserving visitor keys |
| Feedback | Public board, submission, detail, owner list, comments, votes, reviewer API |
| Appeals | Service-user and domain-owner appeals, DNS TXT verification, status lookup, withdrawal, reviewer decisions |
| Trust and safety | Guest identity registry, HMAC network signals, fixed-window rate limits, optional Turnstile server verification |
| Discovery | `sitemap.xml`, `robots.txt`, `llms.txt`, and `/.well-known/ard.json` |
| Docs | Bilingual `/docs` centre with search, categories, TOC, related articles, and local feedback |

Not implemented: email verification, password recovery, MFA, session-list management, automated threat classification at redirect time, public link reporting, and paid subscriptions. See [docs/API.md](docs/API.md) and the public changelog for the current status.

## Membership and quotas

`user_roles` is the single role source: no row is a **Free Member**, `reviewer` is **Moderator**, and `admin` is **Administrator**. Server-side permission checks use `src/shared/permissions.ts`.

| Limit | Guest | Free | Moderator | Administrator |
|---|---|---|---|---|
| Short URLs per day | 5 | 10 | 20 | Unlimited |
| Bio Pages | 1 | 5 | 10 | Unlimited |
| Text share size | 32 KiB | 256 KiB | 512 KiB | Up to 1 MiB request cap |
| Bio links per page | 10 | 10 | 10 | 10 |

Short-URL quotas reset at midnight `Asia/Bangkok` (UTC+7, no DST). Password-protected items, rate limits, CSRF, and request-size limits still apply to every tier.

## Getting started

Requirements: Node.js with npm, and a Cloudflare account for deployment.

```powershell
npm install

# Local secrets (never commit .dev.vars)
Copy-Item .dev.vars.example .dev.vars

# Initialize the local D1 database
npx wrangler d1 migrations apply thepaste-db --local

# Start the Vite dev server (SPA + Worker)
npm run dev
```

`wrangler dev` is also available when a raw Worker dev server is needed. Use the Local Explorer endpoints that Wrangler prints for debugging D1/R2/Worker state.

## Configuration and secrets

Cloudflare bindings are declared in `wrangler.jsonc`:

| Binding | Resource |
|---|---|
| `DB` | D1 database `thepaste-db` |
| `BUCKET` | R2 bucket `thepaste-bucket` |
| `ASSETS` | Static Assets |

Worker secrets (names only; never commit values):

| Secret | Required | Purpose |
|---|---|---|
| `ADMIN_BOOTSTRAP_SECRET` | Yes for administrator bootstrap | Encrypts the one-time initial administrator credentials and authorizes the claim endpoint |
| `ABUSE_HMAC_SECRET` | Recommended | Keyed HMAC for privacy-preserving IP/network abuse signals |
| `TURNSTILE_SECRET_KEY` | Optional | Server-side Turnstile verification when a site key is configured |

Set production secrets with `npx wrangler secret put <NAME>`. Copy `.dev.vars.example` to `.dev.vars` for local development. Administrator bootstrap and recovery are documented in [docs/ADMIN.md](docs/ADMIN.md); abuse controls are in [docs/ABUSE.md](docs/ABUSE.md).

## Database migrations

Migrations are additive by policy and live in `migrations/`. Never edit an applied migration; add a new numbered file.

```powershell
npx wrangler d1 migrations list thepaste-db --local
npx wrangler d1 migrations apply thepaste-db --local
```

Remote migrations require explicit operator approval and are never run automatically:

```powershell
npx wrangler d1 migrations list thepaste-db --remote
npx wrangler d1 migrations apply thepaste-db --remote
```

See [migrations/README.md](migrations/README.md) for the migration-by-migration history and rollback policy.

## Build, test, and deploy

```powershell
npm run typecheck   # Worker, app, node config, and test TypeScript projects
npx vitest run      # full test suite
npm run build       # production build to dist/

# Deployment after explicit approval
npm run build
npx wrangler deploy
```

`npm run deploy` runs the build and deploy in one step. Deployment is intentionally manual. Do not deploy, apply remote migrations, or change bindings without approval.

## Documentation

- [Documentation index](docs/README.md)
- [Architecture overview](docs/ARCHITECTURE.md)
- [Configuration and secrets](docs/CONFIGURATION.md)
- [Frontend architecture](docs/frontend/README.md)
- [API contract](docs/API.md)
- [Authentication](docs/AUTH.md)
- [Security model](docs/SECURITY.md)
- [Routing](docs/ROUTING.md)
- [Short URLs](docs/LINKS.md)
- [Bio Pages](docs/BIO.md)
- [Guest identity and abuse controls](docs/ABUSE.md)
- [Administrator bootstrap](docs/ADMIN.md)
- [SEO and discovery](docs/SEO.md)
- [Internationalization](docs/I18N.md)
- [Design system](docs/DESIGN.md)
- [Component guidelines](docs/COMPONENT_GUIDELINES.md)
- [Frontend rules](docs/FRONTEND_RULES.md)
- [Documentation Centre](docs/DOCUMENTATION.md)
- [D1 migrations](migrations/README.md)

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing code or documentation. Run typecheck, tests, and build before opening a change.

Report vulnerabilities privately to the project maintainers rather than in a public issue. Do not include credentials, session data, or production content in reports or documentation.
