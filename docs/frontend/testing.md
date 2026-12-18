# Frontend testing and conventions

## Commands

```powershell
npm run typecheck   # all TypeScript projects
npx vitest run      # full suite
npm run build       # production verification
```

Vitest uses the Cloudflare Vitest plugin so Worker code runs with real Workers-compatible bindings and local D1/R2 semantics.

## Test layout

`test/` mixes unit, integration, database, API, and UI tests:

- **Contracts and units** - shared guards, validation, quota math, URL normalization, formatting, Markdown parsing, search.
- **Worker and database** - migrations/schema, auth, links, pastes, Bio, feedback, appeals, admin bootstrap, abuse controls, security headers, SEO and discovery.
- **UI** - React rendering for auth, links, Bio, feedback, docs, platform stats, dashboard RBAC, trusted types, and app routing.
- **Documentation** - `test/docs-content.spec.ts` enforces manifest/routes, English/Thai heading parity, FAQ structure, Markdown rendering, search, and link safety.

Tests must not depend on production data or real secrets. Local fixtures and generated guest/member identities are used.

## Browser verification

Frontend changes require a real browser check, not only Vitest:

- `/` with all three workspace tabs
- one creation flow per service
- `/links`, `/pastes`, `/bio/manage`, and the dashboard routes
- `/feedback` and one detail page
- `/docs`, one guide, `/docs/faq`, `/docs/security`
- `/login`, `/register`, one protected redirect
- `/p/:id` and `/u/:username`
- `/appeal` and one form
- a short-link countdown and password gate
- `404`

For each relevant route check 320px and desktop, Light and Dark, Thai and English, keyboard focus, dialog Escape/restore, and empty/error states. Report only checks actually performed.

## Conventions

1. Write a failing test before fixing a bug when practical.
2. Test behavior and contracts, not implementation details.
3. Keep Thai and English Markdown heading structures synchronized when editing public docs.
4. Never weaken assertions to make a change pass.
5. Do not add test-only behavior to production code.
6. Preserve unrelated working-tree changes.
7. Run typecheck, tests, and build before claiming completion.

## Related documents

- [../FRONTEND_RULES.md](../FRONTEND_RULES.md)
- [../DOCUMENTATION.md](../DOCUMENTATION.md)
- [architecture.md](architecture.md)
