# Contributing

## Before you start

1. Read [README.md](README.md) and the [documentation index](docs/README.md).
2. For frontend work, read [docs/DESIGN.md](docs/DESIGN.md), [docs/COMPONENT_GUIDELINES.md](docs/COMPONENT_GUIDELINES.md), and [docs/FRONTEND_RULES.md](docs/FRONTEND_RULES.md).
3. For Worker, D1, R2, or configuration work, read [AGENTS.md](AGENTS.md) and [docs/ROUTING.md](docs/ROUTING.md).

## Local setup

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars
npx wrangler d1 migrations apply thepaste-db --local
npm run dev
```

Never commit `.dev.vars`, credentials, session tokens, or production data.

## Making changes

- Keep the change focused and consistent with the existing architecture.
- Reuse shared components, contracts, helpers, and validation instead of forking them.
- Do not change API contracts, D1 schema, bindings, secrets, permissions, or visibility rules to make a UI change easier.
- Add a new numbered migration instead of editing an applied migration.
- Preserve working-tree changes that are unrelated to your task.
- Update the relevant documentation in the same change.

## Required verification

```powershell
npm run typecheck
npx vitest run
npm run build
```

Frontend changes also require browser checks at 320px, 640px, 1024px, and 1440px in Light and Dark themes, in Thai and English. Do not claim visual verification without performing it.

## Documentation changes

- Internal developer docs belong in `docs/`.
- Public user help belongs in `src/content/docs/{en,th}/` and is registered in `src/content/docs/manifest.ts`.
- Keep English and Thai heading structures synchronized.
- Document only implemented behavior. Mark limited, unavailable, and planned features explicitly.
- Never include secret values, credentials, private tokens, or production session data.

## Deployment and remote operations

Deployment, remote D1 migrations, binding changes, and secret changes require explicit approval. Do not commit or push generated build output.
