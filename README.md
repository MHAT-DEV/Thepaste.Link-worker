# thePaste.link Worker

Cloudflare Worker + React/Vite/Tailwind application for **thePaste.link** - short links, link-in-bio pages, and pastes. The foundation provides routing, API envelope, validation helpers, security headers, i18n, and the public UI. Authentication adds registration, login, logout, sessions, the current-user endpoint, profile dashboard, password change, CSRF and rate-limit protection, and English/Thai auth UI. The URL shortener adds guest/member creation quotas, secure short codes and custom aliases, link management APIs and UI, `GET /:code` countdown interstitials, `GET /:code/go` 302 redirects with best-effort click counts, and Thai-first i18n with member language preferences. Link-in-Bio supports one page per guest or member, up to 10 links with a public first-5 + More toggle, safe raster avatars, username reservations, and explicit guest-to-member claim. Pastes support guest/member limits and visibility rules. Email verification/password recovery are not implemented yet.

## Docs

- [URL shortener (Phase 3)](docs/LINKS.md)
- [Authentication architecture](docs/AUTH.md)
- [Routing matrix](docs/ROUTING.md)
- [API contract](docs/API.md)
- [Internationalization](docs/I18N.md)
- [Design system](docs/DESIGN.md)
- [Component guidelines](docs/COMPONENT_GUIDELINES.md)
- [Frontend rules](docs/FRONTEND_RULES.md)
- [Documentation Centre and creation experience](docs/DOCUMENTATION.md)
- [D1 migrations](migrations/README.md)

## Local commands (PowerShell)

```powershell
npm run dev                 # Vite dev server (Worker + SPA)
npm run typecheck           # Worker, app, node config, and test TypeScript projects
npx vitest run              # all tests (Cloudflare vitest plugin)
npm run build               # production build to dist/
npx vite preview --host 127.0.0.1   # serve the built app locally
npx wrangler types          # regenerate worker-configuration.d.ts after binding/config changes
```

Local D1 migration check (additive migrations only; remote migrations require explicit approval):

```powershell
npx wrangler d1 migrations list thepaste-db --local
npx wrangler d1 migrations apply thepaste-db --local
```

Deployment is intentionally not automated:

```powershell
# After explicit approval only
npm run build
npx wrangler deploy
```

Never apply remote migrations or deploy without approval. Existing bindings are preserved: D1 `thepaste-db` (`DB`, id `d5b151ae-d16d-4799-bac6-a17ad426ea1e`), R2 `thepaste-bucket` (`BUCKET`), and Static Assets (`ASSETS`).

## Documentation Centre and creation UX

The bilingual documentation centre lives at `/docs`, with `/docs/getting-started`, `/docs/guides/:slug`, `/docs/features/:slug`, `/docs/security`, `/docs/faq`, `/docs/troubleshooting`, and `/docs/changelog`. Articles are Markdown files in `src/content/docs/en/` and `src/content/docs/th/`; metadata (categories, titles, descriptions, tags, order, updated dates, related articles) lives separately in `src/content/docs/manifest.ts`, while UI labels stay in locale JSON. Thai and English files keep synced heading structures and FAQ categories.

The wiki UI includes collapsible mobile navigation, expandable sidebar categories, breadcrumbs, an automatic Table of Contents, previous/next and related article links, safe Markdown rendering (no raw HTML, validated links/images, callouts, tables, lists, code blocks with copy buttons, local images), local-only Helpful / Not Helpful feedback, and local English/Thai search over titles, headings, descriptions, guides, and FAQ content. Search never reads private user data.

## Feedback Centre and Smart Create Workspace

- **Feedback Centre:** `/feedback` provides a public searchable/filterable feedback overview with pagination; `/feedback/new` submits bug reports, feature requests, service requests, or general feedback with conditional fields, optional reproduction/expected/actual/technical details, validated evidence URLs, optional contact email, safe Markdown, and public/private visibility. `/feedback/:reference` shows details, labels, status history, resolution summary, comments/replies, and Helpful voting; `/feedback/mine` lists submissions owned by the member session or hashed guest cookie.
- **Feedback security and moderation:** guest ownership is hashed server-side; client-supplied owner IDs and moderation fields are ignored. Public APIs never expose private submissions, contact email, evidence URLs, technical metadata, or submitter identity. Comments and votes are CSRF-protected and rate-limited; duplicate voting and duplicate submissions are prevented. Reviewer status/priority/label mutations live under `/api/feedback/reviewer/*` and require an active `user_roles` reviewer/admin role assigned out of band. There is no seeded admin account or reviewer web dashboard; if no authorized reviewer exists, submission/public read/editing/comments/voting work while official status/priority changes remain unavailable. Migration `migrations/0009_feedback_centre.sql` is additive and has not been applied remotely.
- **Smart Create Workspace:** the homepage hero and promotional pieces are removed. The page opens directly to three ARIA tabs — **Short URL**, **Text Sharing** (แชร์ข้อความ), and **Link-in-Bio** — defaulting to Short URL unless a valid saved tab preference exists. Tabs switch in place without navigation or automatic submission, previously entered form state stays mounted while switching, and successful results replace only the active form using the existing inline result and social-sharing experience.
- **Text Sharing:** existing paste routes/APIs remain compatible while all user-facing terminology uses Text Sharing / แชร์ข้อความ. Formats cover Plain Text, Formatted Text, Source Code, Configuration Files, JSON, XML, YAML, Markdown, Logs, Terminal Output, SQL, and Other UTF-8 Text; highlighting, copy-content, visibility, expiry, password protection, quotas, and safe Markdown/HTML rules are preserved.

Short URL and Text Sharing creation use the inline form/result panel: after server-confirmed success the form collapses, the result card and generated URL remain, Copy Link stays visible, and next actions reset the form or switch services in the same workspace without reloading or deleting resources. A compact Share panel beside Copy Link supports Facebook, X, LINE, Telegram, WhatsApp, Reddit, Email, and native Web Share when supported without sharing passwords, private content, cookies, or access grants. Documentation articles cover feedback usage, categories/statuses, Text Sharing formats and privacy, Smart Tabs, and guest/member permissions; see [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md) and [docs/API.md](docs/API.md).

## Phase 2

Phase 2 adds multi-profile Link-in-Bio (guest 1, member 5), separate account and independent Bio avatars with a per-page daily custom avatar limit (midnight Asia/Bangkok), password protection with PBKDF2 hashes and 30-minute item-scoped grants for Short URLs, Pastes, and Bio pages, a unified three-tab workspace, a `/dashboard` with overview/links/pastes/pages/settings, Dark/Light/System themes, browser language detection with persistent preferences, and the unified Lumen Glass design system. See [docs/API.md](docs/API.md), [docs/BIO.md](docs/BIO.md), [docs/LINKS.md](docs/LINKS.md), [docs/ROUTING.md](docs/ROUTING.md), [docs/DESIGN.md](docs/DESIGN.md), and [migrations/README.md](migrations/README.md). Migration `0007_phase2_profiles_security.sql` is additive and has not been applied remotely.

## Feature improvements

Adds automatic browser language following with persistent manual overrides, authenticated theme preference sync, public aggregate statistics (`GET /api/public/stats`) replacing the homepage status widget, secure appeals/dispute resolution workflows (`/appeal`, `/appeal/user`, `/appeal/domain-owner`, `/appeal/status`), separate guest Management navigation and `/bio/manage`, protected member Dashboard routes, and a Create Bio Page modal. Migration `0008_appeals_preferences_stats.sql` is additive; no remote migrations or deployment were performed. See [docs/API.md](docs/API.md), [docs/SECURITY.md](docs/SECURITY.md), [docs/ROUTING.md](docs/ROUTING.md), and [docs/DESIGN.md](docs/DESIGN.md).
