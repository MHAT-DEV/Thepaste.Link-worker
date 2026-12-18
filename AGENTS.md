# Cloudflare Workers

## Project context

thePaste.link is a Cloudflare Worker plus React 19/Vite SPA for Short URLs, Text Sharing, and Bio Pages.

- Read `README.md` and `docs/README.md` before changing behavior.
- Worker code lives in `worker/`; browser code in `src/`; shared contracts in `src/shared/`; tests in `test/`; internal docs in `docs/`; public help in `src/content/docs/{en,th}/`.
- D1 schema head is `migrations/0012_member_tiers.sql` (version 12). Never edit an applied migration; add the next numbered file.
- Secrets are `ADMIN_BOOTSTRAP_SECRET` (required for bootstrap), `ABUSE_HMAC_SECRET` (recommended), and optional `TURNSTILE_SECRET_KEY`. Never reveal, regenerate, or overwrite a secret value.
- Deployment, remote migrations, binding changes, and secret changes require explicit approval. Never commit or push generated build output.
- Run `npm run typecheck`, `npx vitest run`, and `npm run build` before claiming completion.

STOP. Your knowledge of Cloudflare Workers APIs and limits may be outdated. Always retrieve current documentation before any Workers, KV, R2, D1, Durable Objects, Queues, Vectorize, AI, or Agents SDK task.

## Docs

- https://developers.cloudflare.com/workers/
- MCP: `https://docs.mcp.cloudflare.com/mcp`

For all limits and quotas, retrieve from the product's `/platform/limits/` page. eg. `/workers/platform/limits`

## Commands

| Command | Purpose |
|---------|---------|
| `npx wrangler dev` | Local development |
| `npx wrangler deploy` | Deploy to Cloudflare |
| `npx wrangler types` | Generate TypeScript types |

Run `wrangler types` after changing bindings in wrangler.jsonc.

## Local Explorer (Debugging & Inspection)

When running `npx wrangler dev`, a Local Explorer API is available for inspecting and debugging local Workers, bindings, and storage state. The API base URL is printed in the terminal when the dev server starts.

Key endpoints (relative to the dev server URL):

| Endpoint | Description |
|----------|-------------|
| `GET /cdn-cgi/local/explorer/api/local/workers` | List local Workers and their bindings |
| `GET /cdn-cgi/local/explorer/api/storage/kv/namespaces` | List KV namespaces |
| `GET /cdn-cgi/local/explorer/api/d1/database` | List D1 databases |
| `GET /cdn-cgi/local/explorer/api/r2/buckets` | List R2 buckets |
| `GET /cdn-cgi/local/explorer/api/workers/durable_objects/namespaces` | List Durable Object namespaces |
| `GET /cdn-cgi/local/explorer/api/workflows` | List Workflows |
| `POST /cdn-cgi/local/explorer/api/local/observability/query` | Run a read-only SQL query (SELECT/WITH only) over captured request traces and console logs. Tables: `spans`, `logs` (read attributes via `json(attributes)`). Example: `curl -X POST <base>/cdn-cgi/local/explorer/api/local/observability/query -H 'Content-Type: application/json' -d '{"sql":"SELECT service, name, outcome, duration_ms FROM spans WHERE parent_id IS NULL LIMIT 20"}'` |
| `POST /cdn-cgi/local/explorer/api/local/observability/clear` | Clear all captured traces and logs |

If the routes above don't cover what you need, fetch the full OpenAPI schema (large - use only as a last resort): `GET /cdn-cgi/local/explorer/api`

Use the Local Explorer to debug issues by inspecting storage state (KV keys, D1 rows, R2 objects, DO storage), viewing Worker bindings, and querying request traces and logs captured during the dev session.

## Node.js Compatibility

https://developers.cloudflare.com/workers/runtime-apis/nodejs/

## Errors

- **Error 1102** (CPU/Memory exceeded): Retrieve limits from `/workers/platform/limits/`
- **All errors**: https://developers.cloudflare.com/workers/observability/errors/

## Product Docs

Retrieve API references and limits from:
`/kv/` · `/r2/` · `/d1/` · `/durable-objects/` · `/queues/` · `/vectorize/` · `/workers-ai/` · `/agents/`

## Best Practices (conditional)

If the application uses Durable Objects or Workflows, refer to the relevant best practices:

- Durable Objects: https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/
- Workflows: https://developers.cloudflare.com/workflows/build/rules-of-workflows/

## Frontend changes (mandatory)

Before modifying anything under `src/`, `public/` or `index.html`:

1. Read `docs/DESIGN.md`, `docs/COMPONENT_GUIDELINES.md` and `docs/FRONTEND_RULES.md`.
2. Reuse the shared primitives in `src/components/ui/` and the style constants in `src/lib/ui.ts`.
3. Use design tokens from `src/styles/index.css`; never hardcode colors, materials, shadows, radii, motion durations or control heights when a token exists.
4. Never create a page-specific duplicate of a shared component.
5. Preserve responsive behavior at 320px, 640px, 1024px and 1440px.
6. Support Light, Dark and System themes using the existing `data-theme` mechanism.
7. Support Thai and English: every visible string is an i18next key present in both locale files; never size controls for one language.
8. Keep accessibility: visible focus, labels, `aria-invalid`/`aria-describedby`, status/alert roles, 44px touch targets, `prefers-reduced-motion` and `prefers-reduced-transparency`.
9. Keep the glass budget: glass only on chrome and overlays, one primary glass surface per view, never nested.
10. Motion: transitions over keyframes for repeatable actions, no `transition: all`, no `scale(0)`, no `ease-in` on UI, and never animate keyboard-initiated actions.
11. Re-verify affected routes after changing a shared component.
12. Run `npm run typecheck`, `npx vitest run` and `npm run build` before claiming completion.

A UI change must never alter backend business logic, API contracts, the D1 schema,
Cloudflare bindings, authentication/authorization, visibility or permissions.

