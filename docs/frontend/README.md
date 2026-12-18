# Frontend documentation

This section covers the browser application: React 19 + TypeScript + Vite, the design system, localization, frontend security, performance, and testing. Worker/API details live in [../API.md](../API.md) and [../ROUTING.md](../ROUTING.md).

## Documents

| Document | Covers |
|---|---|
| [architecture.md](architecture.md) | Build pipeline, directory structure, routing, pages, components, state, API client, auth integration, lazy loading |
| [design-system.md](design-system.md) | Tailwind v4 tokens, shared primitives, responsive rules, accessibility, Thai/English localization, themes |
| [security.md](security.md) | CSP, Trusted Types, safe Markdown rendering, link handling, auth/CSRF in the client, secrets boundaries |
| [testing.md](testing.md) | Test layout, commands, browser verification, and contribution conventions |

## Quick facts

- Entry point: `src/main.tsx` mounts `<App />` inside `I18nextProvider` and `BrowserRouter`.
- Route tree: `src/App.tsx`, with route-level code splitting through `src/lib/lazyNamed.ts`.
- Shared Worker/browser contracts: `src/shared/*.ts`.
- API client and error normalization: `src/lib/api.ts`.
- Auth context: `src/lib/auth.tsx`.
- Theme controller: `src/lib/theme.ts`.
- Design tokens: `src/styles/index.css`; canonical class strings: `src/lib/ui.ts`.
- Translations: `src/locales/en/common.json` and `src/locales/th/common.json`.
- Public help content: `src/content/docs/{en,th}/`.

## Conventions

1. Read [../DESIGN.md](../DESIGN.md), [../COMPONENT_GUIDELINES.md](../COMPONENT_GUIDELINES.md), and [../FRONTEND_RULES.md](../FRONTEND_RULES.md) before changing UI.
2. Every visible string is an i18next key in both locale files.
3. Every new surface is checked in Light, Dark, and System themes; at 320px, 640px, 1024px, and 1440px; in Thai and English.
4. Reuse `src/components/ui/` and `src/lib/ui.ts` before adding anything.
5. Run `npm run typecheck`, `npx vitest run`, and `npm run build` before claiming completion.
