# Routing matrix

This document defines how requests are divided between Cloudflare Static Assets, the Worker API, the React SPA, and the root-level short-link namespace.

The matrix is written before implementation and is verified against the built app with `vite preview`.

## Principles

1. **Static assets are served without invoking the Worker whenever possible.** Requests for hashed bundles and root public files must stay free and fast.
2. **API and legacy Worker routes always invoke the Worker.** `/api/*`, `/message`, and `/random` are owned by the Worker.
3. **The Worker runs first for root-level paths that may be short links.** `GET/HEAD /:code` is resolved by the Worker before the SPA fallback can return `index.html`: active links serve the `200` HTML countdown page, `GET /:code/go` returns the `302` redirect and increments clicks, and unknown/disabled/expired codes return a plain `404`. `/:code/go` never falls through to assets/SPA.
4. **Reserved SPA routes never invoke the Worker, except the two dynamic public pages that need server-readable metadata.** They are served the SPA shell directly by Static Assets. React Router renders the page and the page calls the API for data. `/p/*` and `/u/*` run through the Worker first so social crawlers that do not execute JavaScript still receive Open Graph and X card tags; the Worker then serves the same SPA shell.
5. **Unknown nested paths reach the Worker, then fall back to the SPA.** Root-level single segments that are not reserved are short-code candidates; unknown ones return plain 404 instead of the SPA shell. Nested unknown paths still use `env.ASSETS.fetch(request)` and render the translated SPA not-found page.
6. **No catch-all Worker-first mode.** `run_worker_first` is never `true`; it is an allow-list with negative patterns so assets remain asset-first.

## Configuration

`wrangler.jsonc` uses the Cloudflare Vite plugin's input configuration. `assets.directory` is intentionally omitted because the Vite plugin sets the client build output directory.

```jsonc
"assets": {
	"binding": "ASSETS",
	"not_found_handling": "single-page-application",
	"run_worker_first": [
		"/*",
		"!/",
		"!/assets/*",
		"!/favicon.svg",
		"!/theme-init.js",
		"!/login",
		"!/login/*",
		"!/register",
		"!/register/*",
		"!/change-password",
		"!/dashboard",
		"!/dashboard/*",
		"!/admin",
		"!/admin/*",
		"!/links",
		"!/links/*",
		"!/pastes",
		"!/pastes/*",
		"!/appeal",
		"!/appeal/*",
		"!/bio",
		"!/bio/*",
		"!/docs",
		"!/docs/*",
		"!/feedback",
		"!/feedback/*"
	]
}
```

Cloudflare's routing rules for this configuration:

- Assets are matched before the Worker unless a request matches `run_worker_first`.
- When the Worker is invoked first, the Worker decides what to return. It can call `env.ASSETS.fetch(request)` to delegate back to asset/SPA fallback handling.
- Negative `run_worker_first` patterns take precedence over positive patterns regardless of order.
- `not_found_handling: "single-page-application"` serves `/index.html` for unmatched navigation requests.
- Because the compatibility date is after `2025-04-01`, navigation requests served by the SPA do not invoke the Worker. This keeps SPA page navigations and static asset downloads free of Worker request counts.
- Headers in `public/_headers` apply to Static Asset responses. Worker-generated responses apply their own security headers in code.

## Request matrix

| Request | Matches `run_worker_first`? | Handled by | Current result |
|---|---|---|---|
| `GET /` | No (`!/`) | Static Assets | Built `index.html`; React home with shortener |
| `GET /assets/:hashedFile` | No (`!/assets/*`) | Static Assets, immutable cache | JS/CSS/font asset |
| `GET /favicon.svg` | No (`!/favicon.svg`) | Static Assets | SVG favicon |
| `GET /theme-init.js` | No (`!/theme-init.js`) | Static Assets | Pre-paint theme initializer |
| `GET /login` | No (`!/login`, `!/login/*`) | Static Assets SPA fallback | SPA shell; React login page |
| `GET /register` | No (`!/register`, `!/register/*`) | Static Assets SPA fallback | SPA shell; React registration page |
| `GET /change-password` | No (`!/change-password`) | Static Assets SPA fallback | SPA shell; mandatory initial-admin password change |
| `GET /links` and `/links/*` | No (`!/links`, `!/links/*`) | Static Assets SPA fallback | SPA shell; React guest/member link manager |
| `GET /dashboard` and `/dashboard/*` | No (`!/dashboard`, `!/dashboard/*`) | Static Assets SPA fallback | SPA shell; protected overview, links, pastes, Bio pages, usage, settings, security, feedback, plus permission-gated moderation, reports, system, system/users, and system/audit |
| `GET /admin` and `/admin/*` | No (`!/admin`, `!/admin/*`) | Static Assets SPA fallback | SPA shell; legacy paths redirect to `/dashboard/system`. System management lives inside the protected unified dashboard. |
| `GET /p/:pasteId` | Yes (no exemption) | Worker metadata route, then `ASSETS` for the shell | Server-injected Open Graph / X metadata for public pastes; generic `noindex` for private, unlisted, password-protected, expired, or missing content. SPA viewer then loads `GET /api/pastes/:id`. |
| `GET /u/:username` | Yes (no exemption) | Worker metadata route, then `ASSETS` for the shell | Server-injected profile metadata for published public pages; generic `noindex` for unpublished, password-protected, or missing pages. SPA page loads `GET /api/bio/:username`. |
| `GET /docs` and `/docs/*` | No (`!/docs`, `!/docs/*`) | Static Assets SPA fallback | SPA shell; bilingual documentation centre with wiki layout, search, FAQ, and article routes |
| `GET /docs/workflow.svg` | No (`!/docs/*`) | Static Assets | Documentation illustration asset |
| `GET /feedback`, `/feedback/new`, `/feedback/mine`, `/feedback/:reference` | No (`!/feedback`, `!/feedback/*`) | Static Assets SPA fallback | SPA shell; Feedback Centre pages calling `/api/feedback/*` |
| `/api/feedback/*` | Yes | Worker | Feedback Centre JSON APIs: public list/detail, owner/member mine, submissions, edits, comments, votes, and reviewer-authorized moderation endpoints |
| `GET /@:username` | Yes (no exemption) | Worker, then `ASSETS` fallback | Not a profile route; no route/alias to `/u/:username` (Cloudflare asset fallback may 307-encode `@` to `/%40username`) |
| `GET /api/health` | Yes (`/*`, no negative) | Worker | `200` JSON success envelope |
| `POST /api/health` | Yes | Worker | `405` JSON error with `Allow: GET` |
| `GET /sitemap.xml`, `GET /robots.txt` | Yes (`/*`, no negative) | Worker SEO route | Cached XML sitemap / crawler policy; never resolved as a short code |
| `HEAD /sitemap.xml`, `HEAD /robots.txt` | Yes | Worker SEO route | Same headers as `GET`, empty body |
| `POST /sitemap.xml`, `POST /robots.txt` | Yes | Worker SEO route | Plain `405` with `Allow: GET, HEAD` |
| `GET /llms.txt`, `GET /.well-known/ard.json` | Yes (`/*`, no negative) | Worker discovery route | UTF-8 Markdown agent guide / ARD JSON manifest; never SPA fallback |
| `HEAD /llms.txt`, `HEAD /.well-known/ard.json` | Yes | Worker discovery route | Same headers as `GET`, empty body |
| `POST /llms.txt`, `POST /.well-known/ard.json` | Yes | Worker discovery route | Plain `405` with `Allow: GET, HEAD` |
| Other `/.well-known/*`, `/llms.txt/*` | Yes | Worker discovery route | Plain `404`, never SPA HTML |
| `/api/auth/*` | Yes | Worker | Auth JSON endpoints (CSRF + JSON required); a mandatory initial-password session may only use me/logout/password |
| `/api/admin/status` | Yes | Worker | Admin-role status; no credentials |
| `/api/admin/bootstrap/claim` | Yes | Worker | Rate-limited one-time initial credential claim requiring `X-Admin-Bootstrap-Secret` |
| `/api/admin/users` | Yes | Worker | Administrator-only user search; requires `users.read` |
| `/api/admin/users/:id/membership` | Yes | Worker | Administrator-only promote/demote; requires `users.manage_roles`, CSRF, no self-change |
| `/api/admin/audit` | Yes | Worker | Administrator-only credential-free audit list; requires `audit.read` |
| `/api/links`, `/api/links/quota`, `/api/links/:id` | Yes | Worker | Phase 3 link CRUD/quota JSON endpoints (ownership scoped) |
| `/api/preferences/language` | Yes | Worker | Phase 3 member language preference GET/PUT |
| `/api/bio/*` (management + `POST /api/bio/claim`) | Yes | Worker | Guest/member Bio page/link/avatar JSON endpoints plus explicit guest-to-member claim (CSRF + cookie ownership) |
| `GET /api/bio/:username`, `/api/bio/profile/:username`, `/api/bio/avatar/:username` | Yes | Worker | Public Bio profile/avatar JSON/raster endpoints for published member or guest pages (includes usernames `links`, `avatar`, `profile`, `me`, `claim` via `/profile/:username`) |
| `GET /api/unknown` | Yes | Worker | `404` JSON error code `API_NOT_FOUND` |
| `GET /message` | Yes | Worker legacy route | `200` `Hello, World!` |
| `GET /random` | Yes | Worker legacy route | `200` random UUID |
| `GET /test-bindings` | Yes | Reserved root segment → `ASSETS` fallback | No binding details returned; SPA not-found fallback |
| `GET /:code` (single segment, e.g. `/abc123`) | Yes (`/*`, no negative) | Worker short-link resolver | Active/non-expired link -> `200` HTML countdown (guest 5s/member 3s, no destination/Location/click); disabled/expired/unknown -> plain `404 text/plain` (never SPA) |
| `HEAD /:code` | Yes | Worker short-link resolver | Same `200`/`404` headers, empty body, no destination, no click increment |
| `GET /:code/go` | Yes | Worker short-link resolver | Revalidates link, increments click (best effort) -> `302` with `Location`; unknown/disabled/expired/unsafe -> plain `404` (never SPA) |
| `HEAD /:code/go` | Yes | Worker short-link resolver | Plain `405` with `Allow: GET`, empty body, no destination, no increment |
| `POST /:code` | Yes | Worker short-link resolver | Plain `405` with `Allow: GET, HEAD` |
| `GET /unknown/path` | Yes | Worker, then `ASSETS` fallback | SPA not-found page; extra Worker invocation for unknown nested paths is acceptable |
| `GET /_headers` | Yes | Worker, then `ASSETS` fallback | SPA not-found page; `_headers` is not published as an asset |

### Reserved root segments

These first path segments are reserved for the application and must never be issued as short codes or aliases:

- `api`
- `assets`
- `login`
- `register`
- `change-password`
- `dashboard`
- `admin`
- `links` (guest/member link manager)
- `pastes` (guest/member Text Sharing manager; route preserved)
- `appeal` (appeals pages)
- `bio` (guest Bio management)
- `docs` (documentation centre and static documentation assets)
- `feedback` (Feedback Centre pages)
- `p` (public text share prefix)
- `u` (public link-in-bio pages at `/u/:username`)
- `message`, `random` (temporary legacy routes)
- `test-bindings` (removed binding check, kept reserved)
- Public root files: `favicon.svg`, `theme-init.js` (dotted filenames are never short-code candidates); the countdown page uses same-origin `/countdown.js` and `/countdown.css`, which also fall through the Worker short-code resolver to Static Assets.

Short-code generation and custom-alias validation reject this reserved list in code, not only in routing. The list is exported from `src/shared/routing.ts`. Short-code routing (`src/shared/links.ts` `isShortCodeCandidatePath`) accepts only a single lowercase `[a-z0-9_-]{1,64}` segment that is not reserved and not a dotted static filename.

### Canonical Link-in-Bio URL

`/u/:username` is the only canonical public Link-in-Bio route. `/@:username` is not implemented, has no route exemption, and must not receive redirects or compatibility aliases. This is permanent: do not add `@` handling that maps to `/u/:username`. `u` stays in the reserved root segment list so it can never be issued as a short code.

## Adding a new top-level SPA route

1. Add a `!/<segment>` and `!/<segment>/*` entry to `run_worker_first` in `wrangler.jsonc`.
2. Add the segment to the reserved list in `src/shared/routing.ts`.
3. Add the route to this matrix and add a preview routing check.
4. Register the route in React Router.

Nested SPA routes under `/dashboard` or the legacy `/admin` redirect are already covered by their parent exclusions. New public top-level routes such as `/about` are not covered automatically because root-level single segments are the short-link namespace.

## Static asset rules

- Bundled files live under `/assets/*` and are never passed through the Worker first.
- New root-level public files must be added as explicit negatives (or moved under `/assets/*`) and documented here. Otherwise they still resolve, but the Worker runs first and consumes a request quota.
- Security and cache headers for asset-first responses live in `public/_headers`.
- Worker fallback responses clone the asset response and apply the shared security headers in `worker/http/security.ts` (the static profile in `public/_headers` must stay in sync).
- `vite.config.ts` sets `build.assetsInlineLimit: 0` so fonts are emitted as files and never as `data:` URLs, keeping the strict `font-src 'self'` CSP intact.

## Verification checklist

After `npm run build` and `npm run preview`:

- `GET /api/health` returns JSON with `200`, `Cache-Control: no-store`, security headers, and `X-Request-Id`.
- `GET /` returns HTML without `X-Request-Id` (asset-first).
- A hashed file under `/assets/*` returns without `X-Request-Id` and has an immutable cache header.
- `GET /login`, `GET /links`, `GET /dashboard/links`, `GET /dashboard/pages` return the SPA shell without `X-Request-Id`.
- `GET /p/:pasteId` and `GET /u/:username` return the SPA shell with `X-Request-Id` and server-rendered metadata in the HTML head: public content is indexable with a canonical URL, restricted content is generic `noindex` with no title or body. The response must keep the `html` CSP and never include private content.
- `GET /api/bio/demo` returns a JSON success envelope for a published member or guest Bio page and `404 BIO_NOT_FOUND` for unpublished/unknown usernames; `GET /api/bio/me` uses the guest cookie when signed out (`404 BIO_NOT_FOUND` when the guest has no page) and requires member/guest CSRF on mutations; `POST /api/bio/claim` requires an active member session + guest cookie + CSRF.
- `GET /api/bio/avatar/:username` returns raster bytes with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and the `image` CSP for a published profile with an avatar; `404` otherwise (including SVG/unsupported objects).
- The root HTML has `<html lang="th">` by default; the frontend resolves saved preference or Thai without browser auto-selection.
- `GET /@demo` is never redirected or aliased to `/u/demo` and does not render a profile from that prefix.
- `GET /abc123` (an unknown short code) returns plain `404 text/plain` with `X-Request-Id`, never the SPA shell and never a redirect.
- An active short code returns `200` HTML countdown with no destination/click/Location; `HEAD` returns `200` headers with empty body and no increment; `GET /:code/go` returns `302` with `Location` and increments clicks; `HEAD /:code/go` is `405`; disabled/expired/unknown codes return plain `404` on both routes.
- `GET /test-bindings` never returns `{ d1, r2 }`.
- `/message` and `/random` still work.
- `POST /api/health` returns a `405` JSON error envelope.
- `GET /api/does-not-exist` returns a `404` JSON error envelope with code `API_NOT_FOUND`.
- Guest quota/create/list/patch/delete/redirect flow works in preview with manual cookies/CSRF and does not merge guest links when a session is present.

## Known trade-offs

- Unknown nested paths (`/foo/bar`) also reach the Worker because the Cloudflare pattern language supports wildcard matching, not single-segment matching. Known SPA routes are excluded, so normal navigation and static traffic do not pay this cost.
- `/p/*` and `/u/*` invoke the Worker first to inject server-readable social metadata, then serve the SPA shell from `ASSETS`. The data APIs remain separately authorized; the HTML shell never contains private paste text or Bio content.
- `/appeal` / `/appeal/*` and `/bio` / `/bio/*` are reserved root segments and asset-first SPA routes (`!/appeal`, `!/appeal/*`, `!/bio`, `!/bio/*` in `wrangler.jsonc`). `/bio/manage` is the guest Bio management route, and `/dashboard/*` remains protected member-only SPA navigation. `appeal` and `bio` are never valid short-link codes or aliases.
- Public aggregate statistics load from `GET /api/public/stats`; `/api/health` remains Worker-handled for internal monitoring and automated checks, while the homepage no longer shows a user-facing System Status widget.
- Link-in-bio pages use `/u/:username` instead of `/@:username`. During preview verification, Cloudflare Static Assets answered `GET /@demo` with a `307` redirect to `/%40demo`; the encoded path then missed the `!/@*` exclusion and invoked the Worker. The `/u/*` prefix avoids the redirect and keeps the route asset-first.
- Phase 2 adds the root-level Worker action `POST /:code/unlock` (matched alongside `/:code` and `/:code/go`). Because `/:code/unlock` is not an asset-first exclusion, Static Assets cannot bypass the password gate; `run_worker_first` already routes root paths to the Worker before SPA fallback. `/:code` never leaks the destination in HTML.
- `/api/auth/avatar`, `/api/bio/pages/*`, and password unlock APIs are under `/api/*`, so they are always Worker-handled. SPA legacy routes `/links`, `/pastes`, `/dashboard/*` remain asset-first exclusions; `/p/*` and `/u/*` run through the Worker for metadata before serving the shell. `/dashboard` renders the unified dashboard, with member sections plus permission-gated moderation and System Management routes; `/admin` is only a legacy redirect.
- Every new top-level SPA route needs a matching negative pattern. The matrix and tests are the guard against accidentally routing a SPA page through the Worker or a short code into the SPA shell.
- Short-code resolution runs before `env.ASSETS.fetch` only for single-segment lowercase candidates. Workers invoked for unknown nested paths still add one Worker request for that unknown path; normal SPA routes and static assets remain asset-first.
- Short-code redirects and plain 404s are Worker responses, so they include `X-Request-Id` and Worker security headers; they are never cached (`Cache-Control: no-store`).
