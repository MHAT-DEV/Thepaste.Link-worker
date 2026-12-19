# Documentation index

Internal engineering documentation for thePaste.link. Public help content is separate and lives in `src/content/docs/{en,th}/` (rendered at `/docs`).

## Start here

| Document | Covers |
|---|---|
| [README](../README.md) | Project overview, stack, setup, deployment, and commands |
| [CONTRIBUTING](../CONTRIBUTING.md) | Contribution workflow, verification, and safety rules |
| [Architecture overview](ARCHITECTURE.md) | System context, request flow, components, data domains, trust boundaries, deployment |
| [Configuration and secrets](CONFIGURATION.md) | Cloudflare bindings, secret names, local setup, rotation, deployment |
| [Frontend documentation](frontend/README.md) | React architecture, routing, state, API integration, design system, security, performance, and testing |
| [API contract](API.md) | Envelope, error codes, and every implemented API group |
| [Authentication](AUTH.md) | Accounts, sessions, CSRF, password hashing, roles, and rate limits |
| [Security model](SECURITY.md) | Threat controls, password grants, Trusted Types, CSP, HSTS rollout |
| [Routing matrix](ROUTING.md) | Static Assets vs Worker vs SPA ownership |
| [Design system](DESIGN.md) | Tokens, materials, typography, motion, and accessibility standards |
| [Component guidelines](COMPONENT_GUIDELINES.md) | Shared primitives and composition patterns |
| [Frontend rules](FRONTEND_RULES.md) | Mandatory checklist for frontend changes |
| [Internationalization](I18N.md) | Language resolution, locale structure, and copy rules |
| [Documentation Centre](DOCUMENTATION.md) | Public docs content architecture, rendering, search, and authoring |
| [SEO and discovery](SEO.md) | Metadata, sitemap, robots, `llms.txt`, and ARD |

## Services and data

| Document | Covers |
|---|---|
| [Short URLs](LINKS.md) | Link creation, quotas, redirects, password gates, and management |
| [Bio Pages](BIO.md) | Profiles, links, avatars, guest claim, publishing, and passwords |
| [Analytics and sharing](ANALYTICS.md) | Delayed 24-hour analytics, privacy, retention, APIs, dashboards, and universal sharing |
| [Guest identity and abuse controls](ABUSE.md) | Guest history, HMAC signals, risk rules, Turnstile, retention |
| [Administrator bootstrap](ADMIN.md) | One-time admin credentials, mandatory password change, recovery |
| [D1 migrations](../migrations/README.md) | Schema history, migration policy, and rollback guidance |

## Public documentation

| Location | Purpose |
|---|---|
| `src/content/docs/manifest.ts` | Categories, article metadata, routes, ordering, related articles |
| `src/content/docs/content.ts` | Typed raw Markdown imports and language fallback |
| `src/content/docs/en/*.md` | English user help |
| `src/content/docs/th/*.md` | Thai user help (same heading structure) |
| `src/locales/{en,th}/common.json` | Documentation UI labels |

Authoring rules are in [DOCUMENTATION.md](DOCUMENTATION.md).

## Planning documents

`planned-redesign.md` at the repository root is a design proposal, not a description of shipped behavior. Never treat planned quotas, plans, or features in it as implemented.
