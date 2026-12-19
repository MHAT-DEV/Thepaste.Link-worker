# Link-in-Bio (Phase 4 + Phase 1 completion)

Link-in-Bio provides one page per guest browser and tier-based multi-profile pages for registered members (Free 5, Moderator 10, Administrator unlimited), up to 10 links per page, safe raster avatars, global username reservations across accounts and Bio pages, an explicit guest-to-member claim, and an accessible public page that shows the first 5 active links with a More toggle when more exist. The feature reuses the existing Cloudflare Worker, D1 database (`thepaste-db`), R2 bucket (`thepaste-bucket` / `BUCKET`), Static Assets SPA, React 19 UI, and i18n system. No new Cloudflare resources or paid services are used.

## Canonical URL

- Public profile URL: `https://thePaste.link/u/:username` (canonical and permanent).
- `/@username`, `/username`, redirect aliases, or alternative profile URLs are **not** implemented and must never be added.
- Member Bio pages use the existing `users.username`; guest Bio pages choose a Bio username on creation (`[a-z0-9_]{3,24}`). `bio_username_reservations` plus DB uniqueness/triggers keep account usernames and Bio page usernames (member, guest, claimed) globally collision-free under races.
- `/u/*` is excluded from Worker-first routing in `wrangler.jsonc`, so the SPA shell is served asset-first and loads data from `/api/bio/*`. `/u/:username` is never a short-code candidate because `u` is reserved in `src/shared/routing.ts`.

## Database migrations `0004_bio_pages.sql` and `0006_bio_guest_claim.sql`

Additive only; earlier migrations are untouched and no existing table, column, trigger, or index is dropped or renamed. `0004` created member `bio_pages`/`bio_links`; `0006` adds nullable `bio_pages.username` (backfilled from `users.username` with a partial unique index), `bio_username_reservations` (owner types `account`, `bio_page`, `guest_bio_page`, backfilled for existing users, consistency triggers), `guest_bio_pages` (unique per `guest_key_hash` and `username`, hashed-cookie ownership only), `guest_bio_links` (cascading FK), and sets `app_meta.schema_version = '6'`.

### `bio_pages`

| Column | Notes |
|---|---|
| `id` | `TEXT PRIMARY KEY NOT NULL` (UUID) |
| `user_id` | `TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `UNIQUE` (one page per member) |
| `title` | `TEXT NOT NULL`, `CHECK(length(title) BETWEEN 1 AND 80)` |
| `description` | `TEXT NOT NULL DEFAULT ''`, `CHECK(length(description) <= 280)` |
| `avatar_key` | nullable R2 object key |
| `theme` | `TEXT NOT NULL DEFAULT 'minimal'`, bounded length; server validates against theme allow-list |
| `background` | `#rrggbb` `CHECK` (lowercase hex) |
| `text_color` | `#rrggbb` `CHECK` |
| `accent_color` | `#rrggbb` `CHECK` |
| `is_published` | `INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1))` |
| `created_at`, `updated_at` | UTC ISO strings |

Indexes: `idx_bio_pages_published (is_published)`, `idx_bio_pages_updated_at (updated_at)`.

### `bio_links`

| Column | Notes |
|---|---|
| `id` | `TEXT PRIMARY KEY NOT NULL` (UUID) |
| `bio_page_id` | `TEXT NOT NULL REFERENCES bio_pages(id) ON DELETE CASCADE` |
| `title` | `TEXT NOT NULL`, `CHECK(length(title) BETWEEN 1 AND 80)` |
| `destination_url` | `TEXT NOT NULL`, `CHECK(length(destination_url) BETWEEN 1 AND 2048)` |
| `icon` | `TEXT NOT NULL DEFAULT 'link'`, bounded length; server validates against icon allow-list |
| `sort_order` | `INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0)` |
| `is_active` | `INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))` |
| `created_at`, `updated_at` | UTC ISO strings |

Indexes: `idx_bio_links_page_order (bio_page_id, sort_order, created_at, id)`, `idx_bio_links_page_active (bio_page_id, is_active, sort_order)`.

Current schema head is `12` (`0012_member_tiers.sql`). `0004`/`0006` set version 6 when they ran; `0007` later introduced `member_bio_pages`/`member_bio_links` and `0012` made the member page cap tier-aware. The legacy `bio_pages`/`bio_links` tables remain in the database during the compatibility window but are no longer read or written by the Worker.

## Shared contract

`src/shared/bio.ts` defines limits, theme ids, curated palettes, icon ids, avatar MIME allow-list, response types/guards, and safe destination normalization:

- Theme ids: `minimal`, `light`, `dark`, `gradient`, `editorial`.
- Curated palettes (server-side allow-list):
  - Background: `#eef2ea`, `#fbf6ea`, `#ffffff`, `#0e1814`, `#13241d`, `#2a1930`
  - Text: `#13241d`, `#3b4d43`, `#fff8f5`, `#ffffff`
  - Accent: `#b3265a`, `#e9b949`, `#4f9d78`, `#3b82c4`, `#d9603b`, `#7c5cbf`
- Every colour must be an exact curated hex value. Arbitrary hex values, CSS expressions, `url(...)`, and HTML are rejected (`UNSUPPORTED_COLOR`).
- Link icons: `link`, `globe`, `mail`, `instagram`, `youtube`, `x`, `github`, `music`, `video`, `shop`, `calendar`, `heart`, `star`, `book`.
- Limits: title 80 chars, description 280 chars, link title 80 chars, destination URL 2048 chars, max 10 links per page (legacy pages with more than 10 rows are preserved and listed without truncation, but adding links is blocked with `LIMIT_REACHED { max: 10 }` until below the limit; public UI shows the first 5 active links plus an accessible More toggle when more than 5 exist).
- Avatar: `image/png`, `image/jpeg`, `image/webp`, maximum 2 MiB.

The frontend maps validated palette values to static CSS classes (`bio-theme-*`, `bio-surface-*`, `bio-text-*`, `bio-accent-*`) in `src/styles/index.css`, so strict CSP (`style-src 'self'`) is satisfied without inline styles.

## Management API

All management endpoints:

- Resolve an active member session first, otherwise the existing `__Host-thepaste_guest` cookie (minting one when needed). Guests manage pages tied to the SHA-256 hash of that cookie; client-supplied guest ids are ignored. Never store raw guest tokens in D1, logs, or JSON responses.
- Scope every read/write in SQL to the current member or guest hash. Foreign link ids return `404 BIO_LINK_NOT_FOUND`; missing pages return `404 BIO_NOT_FOUND`, never leaking another principal's ownership.
- Require the existing CSRF cookie + `X-CSRF-Token` + Origin/Sec-Fetch-Site checks on every mutation (`POST`/`PATCH`/`PUT`/`DELETE`). Failures return `403 CSRF_INVALID` before body parsing or data changes.
- Accept `Content-Type: application/json` with a 16 KiB body limit (except avatar upload).
- Use parameterized D1 SQL and the standard response envelope with `Cache-Control: no-store` and `X-Request-Id`.
- Apply fixed-window mutation rate limits per member/guest principal and per HMAC IP using `auth_rate_limits`: `bio_page` 120 / 15 min, `bio_link` 300 / 15 min, `bio_avatar` 30 / 15 min (`429 RATE_LIMITED` with `Retry-After`).

| Endpoint | Purpose |
|---|---|
| `GET /api/bio/me` | Own page (`404 BIO_NOT_FOUND` when none exists) |
| `POST /api/bio` | Create the principal's page (`201`; `409 BIO_PAGE_EXISTS` if one exists). Guests must supply `username`; members use the account username. Reserved/colliding usernames return `409 USERNAME_TAKEN`. |
| `POST /api/bio/claim` | Explicit guest-to-member claim: active member session + owning guest cookie + CSRF; preserves page id/username/links/order/avatar/publish state; never overwrites a member page or claims another guest's page (`409 BIO_PAGE_EXISTS` / `404 BIO_NOT_FOUND`); never clears the guest cookie |
| `PATCH /api/bio` | Update title/description/theme/colours and optionally `isPublished` |
| `DELETE /api/bio` | Delete page, links, and stored avatar object; returns `{ deleted: true }` |
| `GET /api/bio/links` | Own links ordered by `sortOrder`, then creation time/id |
| `POST /api/bio/links` | Add link (`201`; max 10 links → `422 LIMIT_REACHED { max: 10 }`) |
| `PATCH /api/bio/links/:id` | Edit link title/URL/icon/`isActive` and reorder with `sortOrder` |
| `DELETE /api/bio/links/:id` | Delete link, normalize remaining sort orders, return `{ deleted: true, id }` |
| `GET /api/bio/me/avatar` | Own avatar bytes (member session or guest cookie principal) |
| `PUT /api/bio/avatar` | Upload/replace avatar from raw image body |
| `DELETE /api/bio/avatar` | Remove avatar from the page and delete the R2 object |

### Page payloads

- `POST /api/bio`: `{ title, username? (required for guests), description?, theme?, background?, textColor?, accentColor? }`. Defaults use the `minimal` preset (`#fbf6ea` / `#13241d` / `#b3265a`). Text is trimmed.
- `PATCH /api/bio`: any subset of `{ title, description, theme, background, textColor, accentColor, isPublished }`; empty patch returns `422 VALIDATION_FAILED`.
- Management responses return `BioPageData`: `id`, `username`, `profileUrl` (`<origin>/u/<username>`), title, description, `avatarUrl` (cache-busted for own avatar or null), theme fields, `isPublished`, `createdAt`, `updatedAt`. Internal `user_id` is never returned.

### Link payloads

- `POST /api/bio/links`: `{ title, destinationUrl, icon?, isActive? }`. New links are appended at the next sort order (default icon `link`, active `true`).
- `PATCH /api/bio/links/:id`: any subset of `{ title, destinationUrl, icon, isActive, sortOrder }`. `sortOrder` must be an integer from `0` to the last valid index (`OUT_OF_RANGE` otherwise). Reordering atomically rewrites affected sort orders in a D1 `batch()` so the list stays contiguous.
- Destinations are normalized with `normalizeDestinationUrl`: only absolute `http://` and `https://` URLs are accepted. `javascript:`, `data:`, `file:`, `ftp:`, protocol-relative `//...`, credentials, and malformed values are rejected (`UNSAFE_URL` / `INVALID_URL`).

## Public API

| Endpoint | Purpose |
|---|---|
| `GET /api/bio/:username` | Published public profile |
| `GET /api/bio/profile/:username` | Collision-free form for usernames colliding with management segments |
| `GET /api/bio/avatar/:username` | Published profile's avatar bytes (raster only) |

Public profile behavior:

- No authentication or CSRF required.
- Published member pages belonging to active accounts and published guest pages resolve; otherwise `404 BIO_NOT_FOUND` (no existence diff between unknown, unpublished, disabled, and malformed usernames).
- Response contains only: `username`, `title`, `description`, `avatarUrl`, `theme { theme, background, textColor, accentColor }`, and `links [{ title, destinationUrl, icon }]` for active valid links in stored display order. The UI renders the first 5 active links and shows an accessible More button only when there are more than 5 active valid links.
- Disabled/inactive links are omitted. Stored unsafe destinations that bypassed normal validation are re-validated and omitted from public output.
- Never returns page/link IDs, `user_id`, timestamps, `sortOrder`, flags, email, password fields, or session data.
- Usernames `links`, `avatar`, `profile`, `me`, and `claim` collide with management path segments; the browser uses `/api/bio/profile/:username` for those (`me` is below the 3-character minimum but still handled). The server supports both forms and management paths remain matched first. `GET /api/bio/claim` is 405; use `/api/bio/profile/claim` for that public username.

## Avatar / R2

- Reuses the existing `BUCKET` R2 binding only; no new bucket or resource.
- Upload: `PUT /api/bio/avatar` with raw image body and `Content-Type: image/png | image/jpeg | image/webp` (required). The declared media type must match magic bytes detected from the content (PNG signature, JPEG `FF D8 FF`, WebP `RIFF....WEBP`).
- SVG, HTML, scripts, mismatched content types, empty bodies, and other formats are rejected: wrong declared media type → `415 UNSUPPORTED_MEDIA_TYPE`; content mismatch/empty → `422 VALIDATION_FAILED` with `INVALID_IMAGE`.
- Size limit: 2 MiB enforced from `Content-Length` when present and by bounded stream reading; oversized bodies → `413 PAYLOAD_TOO_LARGE`.
- Object keys are server-generated random UUID keys scoped by owner: `bio-avatars/<userId>/<uuid>.<ext>` for members and `bio-avatars/guest/<guestKeyHash>/<uuid>.<ext>` for guests (hash only, never the raw token) (`png`/`jpg`/`webp`). Client-supplied keys/paths are never accepted.
- Replacement atomically updates the D1 page row with the new key and deletes the previous R2 object. Deleting the avatar or the page deletes the R2 object. Deleting a user cascades the page row; page deletion service also removes the avatar object.
- Responses: own and public avatar endpoints return `image/*` with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and the `image` CSP profile (`default-src 'none'`). The `avatarUrl` in the public profile is same-origin `/api/bio/avatar/:username`; own management `avatarUrl` is cache-busted `/api/bio/me/avatar?v=<key>`. No credentials or raw keys are exposed.
- Known limitation: images are not resized or transcoded server-side; client/MIME/magic-byte validation is the gate, and the browser crops via CSS.

## Frontend

- `/u/:username` (`src/pages/PublicBioPage.tsx`): public Linktree-style page, no auth required. Shows loading, not-found, error, and ready states; uses the shared `BioPreview` component with safe links (`target="_blank" rel="noopener noreferrer nofollow"`, only validated http/https destinations), avatar with initial fallback, brand mark, display name, description, and active links. Document `title` and meta description come from the profile while ready and localized fallbacks otherwise. User text is rendered only as React text nodes, never as HTML. The strict CSP forbids inline styles/scripts.
- `/dashboard/pages` (`src/components/bio/BioEditor.tsx`): guest/member editor. Loads the page list and the selected page's links from `/api/bio/pages` (or shows the create-page dialog when the principal has no page). Guests choose a Bio username; signed-in members creating with a guest page from the same browser see an explicit Claim guest page action. Supports a page switcher with `used / limit`, title/description editing, avatar mode and upload/remove, add/edit/delete/enable/disable links (max 10), accessible up/down reorder controls, theme preset and curated colour swatches, save, publish/unpublish, password controls, delete page with confirmation dialog, and a live preview derived from the current draft (only active links appear; first 5 plus More toggle).
- Dashboard/header links expose the editor; the member dashboard shows the Bio page action. Mobile and desktop layouts stack the editor and preview (`lg` two-column sticky preview).
- `BioThemeControls` exposes all five presets and accessible `aria-pressed` colour swatches.

## Theme system

Themes are presets over the curated palette allow-list:

| Theme | Background | Text | Accent | Visual treatment |
|---|---|---|---|---|
| Minimal | `#fbf6ea` | `#13241d` | `#b3265a` | Cream paper, ink text, berry accent |
| Light | `#ffffff` | `#13241d` | `#3b82c4` | Clean white with sky accent |
| Dark | `#0e1814` | `#fff8f5` | `#e9b949` | Night green with gold accent |
| Gradient | `#2a1930` | `#fff8f5` | `#d9603b` | Plum gradient surface with coral accent |
| Editorial | `#eef2ea` | `#13241d` | `#b3265a` | Sage paper editorial card |

Because inline styles are blocked by CSP, theme/palette rendering uses static classes in `src/styles/index.css` generated from the fixed palette ids/values; unknown values fall back to the `minimal` classes. Presets are configurable in `BIO_THEMES` and palettes in `BIO_PALETTES` in `src/shared/bio.ts`.

## Internationalization

- Thai is primary/default (`th`), English is fully supported (`en`), preserving Phase 1–3 language resolution and member preference sync.
- All editor, public profile, link management, theme, publish, validation, notification, empty/loading/error, and confirmation copy lives under `bio.*` in `src/locales/en/common.json` and `src/locales/th/common.json` (no hardcoded user-facing React text).
- New API error codes (`BIO_NOT_FOUND`, `BIO_LINK_NOT_FOUND`, `BIO_PAGE_EXISTS`) and validation codes (`UNSUPPORTED_THEME`, `UNSUPPORTED_COLOR`, `UNSUPPORTED_ICON`, `INVALID_IMAGE`, `LIMIT_REACHED`, `OUT_OF_RANGE`) are mapped in `src/i18n/apiErrors.ts` and translated in both locales; `test/i18n.spec.ts` enforces key parity and error coverage.
- Profile document titles/descriptions use profile data with localized fallbacks; `DocumentHead` yields to the public bio route.

## Security summary

- Auth + ownership on every management operation; no cross-member access; no internal ownership details leaked to public API or foreign callers.
- CSRF on every mutation; existing auth/session behavior unchanged.
- http/https-only destinations, curated colour/theme/icon allow-lists, parameterized SQL, 16 KiB JSON / 2 MiB avatar body limits, bounded stream read, mutation rate limits.
- Public/private separation: unpublished/unknown/disabled profiles return 404; disabled links hidden; public response shaped to public fields only.
- Avatar upload validates MIME by content, blocks SVG/script payloads, uses random owned keys, and serves with `nosniff` + no-store image CSP.

## Tests

- `test/bio-phase1.spec.ts`: guest cookie ownership/hash-only storage, isolation, username collisions/races, 10-link enforcement and legacy >10 rows, explicit claim auth/CSRF/atomicity/data preservation/conflicts/concurrency/no cookie clearing.
- `test/bio-multi-profile.spec.ts`: multi-page creation, tier caps, page-scoped links/avatars/passwords, username reservations, and legacy-route compatibility.
- `test/bio-db.spec.ts`: migration version/schema, one page per user unique constraint, multiple links per page, FK/cascade behavior, CHECK constraints.
- `test/bio-api.spec.ts`: authenticated management endpoints, CSRF, ownership isolation, page CRUD/validation, link CRUD/reorder/normalization/limit, unsafe URL/icon rejection, public visibility/privacy/unpublished/unknown/disabled accounts, collision usernames, avatar R2 upload/replace/delete/MIME/size/ownership, rate limiting.
- `test/bio-unit.spec.ts`: shared guards/palettes, client validation, reorder/preview helpers, safe hosts/destinations, avatar file checks/magic bytes, API client paths/fetch logic.
- `test/bio-ui.spec.ts`: public preview/loading/no-HTML rendering/unsafe destination filtering, editor real-data rendering/live preview/publish states/Thai-English, theme selector presets/swatches/disabled state, error translations.
- `test/i18n.spec.ts`, `test/routing.spec.ts`: key parity/error coverage and reserved route namespace.

## Known limitations

- No server-side image resizing/optimization or EXIF stripping/crop pipeline; only bounded raster uploads.
- Curated palettes/themes are intentionally finite; no arbitrary colour picker/CSS.
- Reordering uses accessible up/down controls, not drag-and-drop.
- One bio page per guest browser; member page caps are tier-based: Free 5, Moderator 10, Administrator unlimited. Max 10 links per page for every tier (legacy >10 rows preserved, additions blocked). Bio link clicks are aggregated by the separate delayed analytics system; the Bio page itself keeps no operational click counter.

## Phase 2: multi-profile Bio, avatars, passwords

- Guests keep a single Bio page; members can own multiple independent pages (`member_bio_pages`): Free 5, Moderator 10, Administrator unlimited. Each page has its own ID, username, profile content, appearance, avatar mode, publish state, password, links/order, and timestamps. Existing member pages were copied from legacy `bio_pages` by migration `0007` with original ID, username, content, links, avatar key, publish state, and timestamps preserved.
- Member page creation accepts an explicit `username`; global uniqueness is enforced by `bio_username_reservations` plus DB triggers that abort with `bio_username_taken`/`bio_page_limit_reached` even under concurrent requests. Deleting one page releases only its reservation and grants.
- Guest claim continues to move the guest page ID with its links/avatar/publish state; if the member already owns their tier's page cap (Free 5, Moderator 10, Administrator none) it returns `409 BIO_PAGE_LIMIT_REACHED` without modifying guest data. The old "already has one member page" block is intentionally removed in Phase 2 because members can own multiple pages. A role change never deletes or modifies existing pages; it only changes the cap for later creation.
- Avatars: each member has an independent account avatar (`users.avatar_key`, unlimited updates) and each Bio page selects `avatarMode: "account"` (follows the current account avatar) or `"custom"` (keeps its own R2 object). Custom Bio avatar uploads are limited to one successful update per page per Asia/Bangkok calendar day; failed uploads and mode/account changes do not consume quota. Validation still requires PNG/JPEG/WebP signatures, max 2 MiB, generated object keys, and safe keys.
- Password protection uses PBKDF2 hashes and 30-minute item-scoped HttpOnly/Secure/SameSite=Lax grant cookies; public profile, profile avatar, unlock, and owner APIs follow the rules in `docs/API.md`. Public metadata, title, description, avatar, and links are withheld until unlock; owners are not blocked by their own public gate.
- Bio management UI: page switcher showing `used / limit`, create/delete page, page password panel, avatar mode selector, and copy-public-URL action, in addition to the existing profile/appearance/links editor and live preview.
- Avatar deletion on user deletion relies on the page deletion service path (account deletion is not a user-facing feature yet); user cascade removes DB rows.
- Public profile HTML is a client-rendered SPA shell; social crawlers that do not execute JavaScript see only the default document metadata.
