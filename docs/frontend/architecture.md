# Frontend architecture

## Runtime and build

The frontend is a React 19 single-page application written in TypeScript and built by Vite 8 with three plugins:

- `@vitejs/plugin-react` - JSX transform and React fast refresh.
- `@tailwindcss/vite` - Tailwind CSS v4 generation from `src/styles/index.css`.
- `@cloudflare/vite-plugin` - builds the Worker and client together and produces `dist/worker` plus `dist/client`.

`vite.config.ts` deliberately keeps `assetsInlineLimit: 0` so fonts stay as files and never violate `font-src 'self'`. Client source maps are disabled; the Worker build keeps them because Wrangler uploads them privately (`upload_source_maps: true`). Manual code-splitting groups keep the React runtime, React Router, i18next, locale resources, and Lucide icons in stable vendor chunks.

`src/main.tsx` imports the two self-hosted variable fonts and the global styles, then mounts:

```tsx
<StrictMode>
  <I18nextProvider i18n={i18n}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </I18nextProvider>
</StrictMode>
```

## Directory structure

```text
src/
  App.tsx                  route tree, providers, shell
  main.tsx                 browser entry point
  components/
    ui/                    shared primitives (Button, Alert, Field, Dialog, ...)
    auth/                  auth layout/fields, ProtectedRoute, membership UI
    dashboard/             dashboard layout, PermissionRoute, navigation
    links/                 short-URL forms, results, manager, quota
    pastes/                text-share composer, result, manager, Markdown/code views
    bio/                   Bio editor, preview, theme controls
    feedback/              feedback forms, badges, summaries
    docs/                  Docs shell, sidebar, search, Markdown renderer
    admin/                 administrator role management
  content/docs/            public help Markdown, manifest, raw imports
  i18n/                    i18next setup, language resolution, error mapping
  locales/{en,th}/         UI translation JSON
  lib/                     API client, auth context, theme, forms, SEO, helpers
  pages/                   route components (public, dashboard, docs, feedback, appeals)
  shared/                  contracts shared with the Worker
  styles/                  design tokens, global CSS, docs prose CSS
```

## Routing and pages

`src/App.tsx` owns the route tree. Public routes include:

- `/` - Smart Create Workspace (Short URL, Text Sharing, Link-in-Bio tabs).
- `/login`, `/register`, `/change-password`.
- `/links`, `/pastes`, `/bio/manage` - guest/member management.
- `/appeal`, `/appeal/user`, `/appeal/domain-owner`, `/appeal/status`.
- `/docs`, `/docs/getting-started`, `/docs/guides/:slug`, `/docs/features/:slug`, `/docs/security`, `/docs/faq`, `/docs/troubleshooting`, `/docs/changelog`.
- `/feedback`, `/feedback/new`, `/feedback/mine`, `/feedback/:reference`.
- `/p/:pasteId` and `/u/:username` - public text share and Bio profile.
- `/admin`, `/admin/*` - redirect to `/dashboard/system`.
- `*` - localized not-found page.

`/dashboard` is wrapped in `ProtectedRoute` and contains child routes: index overview, `links`, `pages`, `pastes`, `usage`, `settings`, `security`, `feedback`, `moderation`, `reports`, `system`, `system/users`, `system/audit`. Routes with elevated access are additionally wrapped in `PermissionRoute`, which reads the permission catalog from `src/shared/permissions.ts`.

Route components are lazy loaded with `lazyNamed(() => import(...), 'NamedExport')` inside a `Suspense` boundary using `RouteFallback`. The homepage stays in the entry chunk.

## Components and layout

- `src/components/ui/` holds generic primitives. Their APIs and composition rules are in [../COMPONENT_GUIDELINES.md](../COMPONENT_GUIDELINES.md).
- Domain components are grouped by product area and compose primitives with layout classes.
- `DashboardLayout` provides the desktop sidebar and mobile pill navigation.
- `ProtectedRoute` gates member routes; `PermissionRoute` gates role-specific dashboard sections.
- `SiteHeader` owns top-level navigation and the guest Management disclosure.

Never create a page-specific copy of a shared primitive. A new visual variant belongs in the shared component.

## State, hooks, and context

The app uses local React state plus two cross-cutting contexts:

- **Auth** (`src/lib/auth.tsx`): `AuthProvider` calls `GET /api/auth/me` on mount and exposes `status` (`loading`, `error`, `guest`, `authenticated`), `user`, `expiresAt`, `errorCode`, `retry`, `signIn`, `signUp`, `signOut`, and `changePassword`. The explicit anonymous payload and `401 UNAUTHENTICATED` are both treated as guest.
- **Theme** (`src/lib/theme.ts`): `useTheme()` is the single controller for `light`, `dark`, and `system`. It reads/writes `localStorage`, follows `prefers-color-scheme`, listens for storage and custom change events, and applies `data-theme` / `data-theme-preference` to `<html>`.

`LanguagePreferenceSync` and `ThemePreferenceSync` components load and persist account preferences after authentication. Feature hooks such as `useLinkQuota` wrap repeated API calls. No global state library is used.

## API client and authentication integration

`src/lib/api.ts` is the only HTTP client:

- It calls same-origin `/api/*` endpoints with `credentials: 'same-origin'`.
- It reads the CSRF cookie and sends `X-CSRF-Token` on mutations.
- It parses the standard `{ ok, data | error, meta }` envelope.
- `ApiClientError` carries the stable server code, `params`, and validation `issues`.
- `normalizeApiError` maps network and malformed-response failures to `NETWORK_ERROR`, `INVALID_RESPONSE`, or `UNKNOWN`.
- `src/i18n/apiErrors.ts` translates stable codes; components never display raw server prose.

Server authorization is authoritative. The client uses membership and permissions only to decide what to render.

## Lazy loading and performance

- Route-level code splitting keeps the homepage small and loads managers, docs, editors, and dashboard pages on demand.
- Vendor groups prevent framework code from being duplicated across route chunks.
- Fonts are self-hosted files, images have explicit dimensions, and non-critical avatar previews use `loading="lazy"` / `decoding="async"`.
- Long lists and code blocks scroll inside their own containers; the page never scrolls horizontally.
- Measure with the browser tools before and after changes; do not add dependencies for micro-optimizations.

## Related documents

- [design-system.md](design-system.md)
- [security.md](security.md)
- [testing.md](testing.md)
- [../ROUTING.md](../ROUTING.md)
- [../API.md](../API.md)
