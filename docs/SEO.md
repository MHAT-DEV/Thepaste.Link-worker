# SEO

This document describes the basic SEO implementation for thePaste.link. It
covers crawlable public pages, canonical URLs, social metadata, structured
data, the sitemap, robots policy, and the indexing rules for user content.

The implementation is intentionally small. It includes `llms.txt` and an
Agentic Resource Discovery (ARD) manifest, but not an SEO admin dashboard,
IndexNow, AI crawler management, keyword research, or analytics. These
discovery files guide agents; they do not control crawler permissions,
training, or indexing.

## Public endpoints

| URL | Response | Owner |
|---|---|---|
| `https://thepaste.link/sitemap.xml` | XML sitemap, `application/xml; charset=utf-8` | Worker |
| `https://thepaste.link/robots.txt` | Crawler policy, `text/plain; charset=utf-8` | Worker |
| `https://thepaste.link/llms.txt` | Agent guidance, Markdown served as `text/plain; charset=utf-8` | Worker |
| `https://thepaste.link/.well-known/ard.json` | ARD manifest, `application/json; charset=utf-8` | Worker |

All four routes are handled by `worker/routes/seo.ts` before root-level
short-link resolution. They are public, cached, and do not read D1 or R2. `GET`
and `HEAD` are supported; other methods return `405` with `Allow: GET, HEAD`.
Unknown resources under `/.well-known/` and under `/llms.txt/` return a plain
`404`, never the SPA HTML shell.

## AI agent discovery

`worker/discovery/catalog.ts` owns both discovery documents so their public
resource lists stay synchronized.

### `/llms.txt`

The file follows the [llms.txt specification](https://llmstxt.org/): one H1,
a blockquote summary, a `Base URL`, H2 sections, and Markdown link lists. It
lists only public site and documentation entry points, describes the services,
names the public health endpoint, and points to security/appeal/feedback
resources. It contains no user content, unlisted pages, dashboard or
administrative routes, credentials, tokens, or internal endpoints. The Worker
serves it as UTF-8 `text/plain` with `Cache-Control: public, max-age=3600,
stale-while-revalidate=86400`.

### `/.well-known/ard.json`

The manifest follows the [ARD specification](https://agenticresourcediscovery.org/spec/)
and the [Lighthouse ARD discovery guidance](https://developer.chrome.com/docs/lighthouse/agentic-browsing/ard).
Its `ArdManifest` shape is:

```json
{
  "specVersion": "1.0",
  "host": {
    "displayName": "thePaste.link",
    "identifier": "https://thepaste.link/",
    "documentationUrl": "https://thepaste.link/docs",
    "logoUrl": "https://thepaste.link/favicon.svg"
  },
  "entries": [
    {
      "identifier": "urn:air:thepaste.link:resource:llms-txt",
      "displayName": "thePaste.link Agent Guide",
      "type": "application/agent-skills+md",
      "url": "https://thepaste.link/llms.txt",
      "description": "Concise Markdown guide for AI agents to thePaste.link public services, documentation, discovery resources, and security policies.",
      "representativeQueries": ["..."],
      "capabilities": ["site-discovery", "documentation-navigation"],
      "tags": ["documentation", "agent-guide", "url-shortener", "text-sharing", "bio-pages"]
    }
  ]
}
```

The only advertised agentic artifact is the public `llms.txt` guide. This site
does not expose an MCP server, A2A agent, agent registry, or agent skill bundle,
so none is invented. The entry uses exactly one of `url` or `data`, a
`urn:air:` identifier, 2-5 representative queries, and no unsupported schema
fields. The manifest is also advertised by:

- `Agentmap: https://thepaste.link/.well-known/ard.json` in `robots.txt`;
- `<link rel="ard" href="https://thepaste.link/.well-known/ard.json" />` in
  `index.html`.

### Maintaining the catalog

1. Add or remove a public resource only in `worker/discovery/catalog.ts`.
2. Never list authenticated, private, unlisted, password-protected, dashboard,
   admin, or internal API resources.
3. Keep documentation links derived from `src/content/docs/manifest.ts` so the
   catalog follows real published articles.
4. Keep absolute HTTPS URLs through `toCanonicalUrl`.
5. If a real MCP server, A2A agent, skill bundle, or registry is added later,
   add a schema-valid ARD entry for that artifact; do not add placeholder
   entries.
6. Re-run the official ARD conformance tool against the generated manifest when
   the entry shape changes.

## Canonical URL rules

The production origin is `https://thepaste.link`, declared once as
`APP_ORIGIN` in `src/shared/app.ts`. Share URLs and SEO URLs reuse it.

`src/shared/seo.ts` owns the path rules:

- Always use HTTPS and the production hostname, never the request host.
- Remove query strings and fragments.
- Collapse duplicate slashes.
- Ensure a leading slash.
- Remove the trailing slash, except for the homepage: `https://thepaste.link/`.
- Keep the path case-sensitive.

Canonical links are emitted only for pages that are meant to be indexed. A
`noindex` page, password gate, missing page, expired page, or error state has no
canonical link. Unrelated pages are never canonicalized to the homepage.

## Page metadata

Metadata is generated in `src/lib/seo.ts` and applied at runtime:

- `src/components/DocumentHead.tsx` handles static public routes and
  documentation articles.
- `src/pages/PublicBioPage.tsx` handles `/u/:username`.
- `src/pages/PublicPastePage.tsx` handles `/p/:pasteId`.

`index.html` contains safe static defaults for the first paint, including the
title, description, favicon, Open Graph image, image dimensions, and Twitter
Card type. The runtime metadata replaces them with page-specific values.

Each indexable page gets:

- a unique `<title>` and meta description;
- a self-referencing canonical URL;
- `<meta name="robots" content="index, follow">`;
- Open Graph title, description, URL, type, locale, site name, and image;
- Twitter/X `summary_large_image` metadata;
- JSON-LD where appropriate.

The default social image is `public/og-image.png` (1200 x 630).

## Structured data

The homepage emits one JSON-LD graph with accurate `Organization`, `WebSite`,
and `SoftwareApplication` nodes. It uses the real product name, production URL,
description, and favicon as the logo. It does not include ratings, reviews,
awards, prices, or offers.

Structured data is generated with `buildHomeStructuredData` and serialized
with script-breaking characters escaped. Other pages do not duplicate it.

## International SEO

The site has one URL per page and switches Thai/English at runtime with
i18next. Therefore:

- `<html lang>` and `dir` are updated by the existing i18n setup
  (`src/i18n/index.ts`); `index.html` starts with the Thai default.
- Titles and descriptions are localized, including documentation titles from
  `src/content/docs/manifest.ts`.
- Open Graph locales use `th_TH` / `en_US` with the other locale as
  `og:locale:alternate`.
- No `hreflang` links are emitted because no equivalent language-specific URLs
  exist. Adding them for one URL would be inaccurate.
- User-generated bio titles, descriptions, and paste titles are never
  translated.

## Indexing rules

### Indexable

- `/`
- `/docs` and every article listed in `src/content/docs/manifest.ts`
- `/feedback`
- `/appeal`
- `/u/:username` only after the public Bio API returns a published public page
- `/p/:pasteId` only when the resolved paste is Public, has no password, and
  has not expired

### Noindex

- Login, registration, dashboard, admin, account, and management routes
- `/links`, `/pastes`, `/bio/manage`, and their child routes
- Feedback and appeal subpages that are forms, owner views, or status lookups
- Unknown routes and documentation not-found pages
- Bio loading, password-gated, missing, and error states
- Paste Unlisted, Private, password-gated, expired, deleted/missing, loading,
  and error states

Private and restricted pages use generic metadata. Protected paste text and
bio details are never written into titles, descriptions, canonical links, or
structured data.

### Short URLs

Short-link countdown and redirect endpoints are not in the sitemap and are not
indexed. The existing Worker responses keep `X-Robots-Tag: noindex, nofollow`,
and all redirect, password, threat-protection, and click-count behavior is
unchanged.

## Sitemap

`worker/routes/seo.ts` builds `/sitemap.xml` from an explicit allow-list:

- the homepage;
- the documentation index;
- the public Feedback Centre and Appeals landing pages;
- every documentation article, with its `updatedAt` date as `lastmod`.

Entries are deduplicated and rendered as absolute HTTPS URLs. The sitemap
never includes user content, short-link redirect endpoints, login, dashboard,
admin, API, or account-management routes. It never exposes private
destinations. `lastmod` comes only from real documentation metadata; it is not
invented for other pages.

## robots.txt

`https://thepaste.link/robots.txt`:

- allows normal crawling of public pages;
- disallows `/api/`, `/admin`, `/dashboard`, `/login`, `/register`, `/links`,
  `/pastes`, `/bio`, `/feedback/mine`, and `/feedback/new`;
- does not block `/llms.txt`, `/.well-known/`, `/assets/*`, `/favicon.svg`,
  `/theme-init.js`, `/p/*`, or `/u/*`;
- advertises `https://thepaste.link/sitemap.xml` and
  `Agentmap: https://thepaste.link/.well-known/ard.json`.

Robots rules are a crawl hint, not a security boundary. Authentication,
authorization, ownership checks, password gates, and `noindex` metadata remain
the protection for private content.

## Performance notes

The audit found the existing performance baseline already sound: fonts are
self-hosted fontsource files emitted as files (never `data:` URLs), hashed
assets use immutable caching, the app is responsive from 320px up, and every
`<img>` has explicit dimensions and alt text. Non-critical avatar previews in
the Bio editor and Dashboard settings now use `loading="lazy"` and
`decoding="async"`. The public Bio avatar stays eager because it is part of the
page's primary content. No new dependency or paid service was added.

## Updating metadata

1. **Static public page:** add or change its title/description keys under
   `seo.*` in both `src/locales/en/common.json` and
   `src/locales/th/common.json`, then map the route in
   `buildRouteMetadata` (`src/lib/seo.ts`).
2. **Documentation article:** edit the article's `title`, `description`, and
   `updatedAt` in `src/content/docs/manifest.ts`. The page metadata and sitemap
   `lastmod` update from the same source.
3. **Bio or text share:** update `buildBioMetadata` or `buildPasteMetadata` in
   `src/lib/seo.ts`. Keep restricted states on the `noindex` path and keep user
   content out of metadata unless the page is public and eligible.
4. **Default social image:** replace `public/og-image.png` with a 1200 x 630
   image and keep the dimensions in `src/shared/seo.ts` in sync.
5. **Canonical origin:** change `APP_ORIGIN` only when the production domain
   actually changes, then update this document and affected tests.

After metadata changes, run:

```powershell
npm run typecheck
npx vitest run
npm run build
```

## Submitting the sitemap

### Google Search Console

1. Open <https://search.google.com/search-console>.
2. Add the `thepaste.link` property. Verify it with the DNS method when
   possible, or with an HTML verification file for the domain.
3. Open **Sitemaps** under **Indexing**.
4. Submit `https://thepaste.link/sitemap.xml`.
5. Use **URL Inspection** on the homepage and a documentation article to
   confirm that Google can fetch and render them.
6. Check **Pages** for excluded URLs. Private, noindex, and disallowed pages
   are expected to be excluded.

### Bing Webmaster Tools

1. Open <https://www.bing.com/webmasters>.
2. Add `https://thepaste.link` and verify the site. Importing from Google
   Search Console is allowed when both accounts are connected.
3. Open **Sitemaps** and submit `https://thepaste.link/sitemap.xml`.
4. Use **URL Inspection** to check the homepage and one documentation page.

Do not submit `/p/*`, `/u/*`, short-link codes, dashboard URLs, or API URLs as
sitemaps. They are either user-controlled or private.

## Tests

`test/seo.spec.ts` covers:

- canonical normalization and the production HTTPS origin;
- unique Thai/English metadata for the homepage, docs index, and articles;
- noindex behavior for private, account, management, and unknown pages;
- Bio indexing and exclusion states without content leaks;
- Text Sharing indexability for Public, Unlisted, Private, password-protected,
  expired, and missing content;
- JSON-LD validity, accuracy, and script escaping;
- sitemap allow-list, redirect exclusion, XML structure, `lastmod`, and
  absolute URLs;
- robots output and HTTP content types, caching, `HEAD`, and `405` handling.

`test/discovery.spec.ts` covers:

- `/llms.txt` status, exact content type, H1 count, Markdown (not SPA HTML),
  canonical HTTPS links, privacy exclusions, `HEAD`, and `405`;
- `/.well-known/ard.json` status, exact content type, JSON parsing, manifest
  and entry shape, URN, exactly one `url`, 2-5 representative queries, public
  artifact reachability, `HEAD`, and `405`;
- plain `404` for unknown discovery namespaces;
- `Agentmap` in robots and `rel="ard"` in the HTML document.

The manifest was also checked with the official ARD conformance tool:
`CONFORMANCE STATUS: PASS`, 0 errors, 0 warnings.
