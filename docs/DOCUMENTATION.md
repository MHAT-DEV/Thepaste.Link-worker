# Documentation Centre and creation experience

This document explains how the in-app documentation is authored, rendered, searched, and tested, plus the inline creation result and sharing behaviour on the home workspace.

## Documentation content structure

Content and metadata are separate and live in one dedicated directory:

```text
src/content/docs/
  manifest.ts          # categories, article metadata, route paths, order, tags, related articles
  content.ts           # typed raw Markdown imports and language/fallback resolution
  en/
    getting-started.md
    guides/*.md
    features/*.md
    security.md
    faq.md
    troubleshooting.md
    changelog.md
  th/
    ...                # same file paths and heading structure as en/
```

- UI labels for documentation navigation, search, feedback, and sharing live in `src/locales/en/common.json` and `src/locales/th/common.json`. Article prose never lives in the translation JSON files.
- `manifest.ts` owns category/article titles, descriptions, tags, updated dates, ordering, related article IDs, and public SPA paths. Markdown files own body content only.
- `content.ts` imports every Markdown file as raw text (`?raw`) through Vite. This keeps content out of network requests, needs no CMS or external search service, and works in the SPA build and tests.
- English and Thai files follow the same heading levels and FAQ structure. `test/docs-content.spec.ts` checks synchronized structure and required routes.
- Missing Thai content falls back to English with a visible notice; missing articles render the localized documentation not-found page. Manual language choice and browser detection are handled by the existing i18n layer.

### Routes

| Route | Content |
| --- | --- |
| `/docs` | Documentation home with hero search and category cards |
| `/docs/getting-started` | Platform basics, accounts, guest/member differences, navigation, preferences |
| `/docs/guides/:slug` | Step-by-step guides (`creating-a-short-link`, `creating-a-text-share`, `creating-a-bio-page`) |
| `/docs/features/:slug` | Feature reference (`short-url`, `text-sharing`, `bio-pages`, `dashboard-management`, `feedback`) |
| `/docs/security` | Threat classification status, policies, reports, appeals, privacy |
| `/docs/faq` | Searchable FAQ grouped by category |
| `/docs/troubleshooting` | Common issues and fixes |
| `/docs/changelog` | Release notes and unavailable features |

`/docs` is also reserved in `src/shared/routing.ts` and excluded from Worker-first routing in `wrangler.jsonc` so it can never be issued as a short-link code. The documentation illustration `/docs/workflow.svg` is a static asset under `public/docs/`.

### Authoring an article

1. Add an entry to `DOCS_ARTICLES` in `src/content/docs/manifest.ts` with `id`, `slug`, `path`, `categoryId`, `order`, `updatedAt`, `tags`, `related`, and English/Thai title and description.
2. Create `src/content/docs/en/<slug>.md` and `src/content/docs/th/<slug>.md` with the same heading levels. Do not add a top-level `#` title; the article header uses metadata.
3. Import both files in `src/content/docs/content.ts` and add them to `DOCS_CONTENT.en` and `DOCS_CONTENT.th`.
4. Use internal links such as `/docs/features/short-url` and keep external links to `http:`, `https:`, or `mailto:`.
5. Only document implemented behaviour. Label planned or unavailable features explicitly.
6. Run `npm run typecheck`, `npx vitest run`, and `npm run build`.

### Markdown conventions

- Headings `##` and `###` generate the right-hand Table of Contents and anchor IDs. Thai letters and tone marks are preserved in slugs.
- Code fences render with syntax highlighting when the language is supported and a copy-code button.
- Tables, ordered/unordered lists, blockquotes, local images (`/docs/...`), inline code, and links are supported.
- Callouts use `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, or `> [!CAUTION]`.
- Raw HTML is disabled. Markdown links/images are validated by `normalizeDocsLink` / `normalizeDocsImageSrc`: internal paths are limited to documentation routes, external links allow only `http:`, `https:`, and `mailto:`, and unsafe schemes render as inert text. External links open with `target="_blank"` and `rel="noopener noreferrer nofollow"`.
- FAQ files use `##` for a category, `###` for a question, and the following Markdown as the answer. `parseFaqMarkdown` turns this into categorized, anchored `<details>` entries.

### Search and UI

- `src/lib/docs/search.ts` builds a local in-memory index from article titles, headings, descriptions, tags, body text, and FAQ questions/answers. It is language-scoped, supports Thai and English substring queries, scores title/heading matches higher than body matches, and returns contextual excerpts.
- Search never reads user data or calls an external service.
- `DocsSearch` provides a labeled combobox input, `Ctrl+K`/`Cmd+K` focus shortcut, arrow-key result movement, Enter navigation, Escape clearing, live result counts, and empty/no-result states.
- `DocsShell` composes the collapsible mobile navigation, expandable sidebar categories, breadcrumbs, main article, and desktop table of contents. Article pages include previous/next links, related articles, and local-only Helpful / Not Helpful feedback stored in `localStorage`.

## Feedback Centre and Smart Create Workspace

This document also covers the newer Feedback Centre and Smart Create Workspace architecture:

- Feedback content/data lives in D1 migration `0009_feedback_centre.sql`; APIs are implemented in `worker/feedback/*` and `worker/routes/feedback.ts`; UI pages are in `src/pages/feedback/` and `src/components/feedback/` with Thai/English strings in locale JSON.
- Feedback references (`FB-…`) are public identifiers; internal IDs and owner hashes stay server-side. Public API projections exclude private submissions, contact email, evidence URLs, technical metadata, and submitter identity. Guest ownership uses the existing hashed guest cookie and member ownership uses the session; moderation fields are ignored on owner endpoints.
- Reviewer endpoints require the existing `user_roles` reviewer/admin table assignment and CSRF on writes. No admin accounts are seeded. Moderator and Administrator surfaces live inside the protected unified dashboard (`/dashboard/moderation`, `/dashboard/reports`, `/dashboard/system`, `/dashboard/system/users`, `/dashboard/system/audit`); several sections are marked unavailable.
- The homepage runs the Smart Create Workspace with three tabs: Short URL, Text Sharing (legacy `/pastes` routes and APIs preserved internally), and Link-in-Bio. Tab preference uses `localStorage` key `thepaste:workspace-tab`; invalid values fall back to Short URL. Visited panels stay mounted so form input survives tab switching, while only the selected panel is visible.
- Text Sharing format selection maps to existing `contentType`/`syntaxLanguage` storage so existing records/APIs remain compatible. Documentation articles live in Markdown under `src/content/docs/en` and `src/content/docs/th` and the article manifest is in `src/content/docs/manifest.ts`; FAQ content uses `##` categories and `###` questions.

## Inline creation result and sharing

`ShortenForm` and `PasteComposer` render either the creation form or a result view inside the same panel:

- On success, `created` is set only after the server confirms creation. The active form unmounts inside the panel and `ShortenResult` / `PasteResult` replaces it with the existing success banner, generated URL, Copy Link button, and next actions.
- Result actions call `onCreateAnother` to reset fields locally, or `onSwitchCreation` so `HomePage` advances the target form's key and selects that tab. This shows a fresh form in the same workspace without a route change, reload, or deletion of existing resources.
- `src/lib/submission.ts` provides a synchronous single-flight lock used by both forms so double clicks or duplicate submit events cannot send a second request. Errors keep the form visible with server validation details, and success is never shown before the response.
- Existing quotas, validation, CSRF, and API payloads are unchanged.

### Social sharing

- `src/lib/share.ts` builds URL-encoded destinations for Facebook, X, LINE, Telegram, WhatsApp, Reddit, and Email, and wraps native Web Share (`navigator.share`) with fallback outcomes.
- `SharePanel` sits beside Copy Link, expands only on user interaction, opens web destinations in a new tab with `rel="noopener noreferrer"`, closes on Escape, and shows privacy notices for password-protected or private resources.
- Sharing receives only the generated resource URL, optional non-private title, selected-language share text, and privacy booleans. Paste content, passwords, session cookies, and access grants are never passed to share destinations. Private paste titles are omitted, and password-protected resources show a reminder that recipients need the password.
