# Design system and UI conventions

The full visual specification is [../DESIGN.md](../DESIGN.md); component APIs are in [../COMPONENT_GUIDELINES.md](../COMPONENT_GUIDELINES.md). This page summarizes how the frontend consumes them.

## Tailwind CSS v4 and tokens

- `src/styles/index.css` defines CSS custom properties for color, material, radius, shadow, motion, and layering.
- Tailwind v4 is configured through the `@theme inline` block, which exposes tokens as utilities such as `bg-surface`, `text-muted`, `border-line`, `rounded-panel`, and `shadow-[var(--shadow-card)]`.
- Components consume utilities; they never hardcode hex colors or one-off shadows.
- `src/lib/ui.ts` centralizes repeated class recipes: `panelClass`, `sheetClass`, `fieldClass`, `buttonClass`, `badgeClass`, `alertClass`, and text roles.
- `data-theme="light" | "dark"` on `<html>` selects the palette. `data-theme-preference` records `light`, `dark`, or `system`.

Add a token to `index.css` first, then a helper in `ui.ts`, then use it in components. Never invent a page-specific color.

## Shared primitives

`src/components/ui/` contains `Button`, `Badge`, `Alert`, `Panel`, `PageHeader`, `Field`, `Input`, `Textarea`, `Select`, `FieldError`, `EmptyState`, `Spinner`, `TabList`, `Dialog`, `StatusSheet`, `RouteFallback`, and related primitives.

Rules:

- One `h1` per route through `PageHeader`.
- `Field` wires hint/error IDs; controls receive `aria-invalid` and `aria-describedby`.
- `Dialog` owns focus trapping, Escape handling, scroll lock, and focus restore. Do not add a second trap.
- Status messages use `role="status"`; errors use `role="alert"`.
- Touch targets are at least 44px for primary controls.

## Responsive design

- Supported widths: 320px, 640px, 1024px, 1440px.
- The shell is `max-w-[76rem]` with `px-5 sm:px-8 lg:px-10`.
- Use fluid `minmax(0, 1fr)` tracks, wrapping controls, and `min-h` instead of fixed heights.
- Long URLs, hashes, and Thai/Latin mixed strings use `break-all` / `break-words`, with scrolling confined to the component.
- Dashboard navigation is a sidebar at `lg` and a scrollable pill row below it. Docs use a sidebar, article column, and TOC, with the TOC collapsed into `<details>` below `xl`.

## Accessibility

WCAG 2.2 AA is the floor:

- 4.5:1 body text, 3:1 large text and non-text UI.
- Visible 2px focus ring with offset.
- Labels for every control.
- Keyboard-operable tabs, dialogs, menus, search combobox, and reorder controls.
- `prefers-reduced-motion` removes movement while keeping color/opacity feedback.
- `prefers-reduced-transparency` replaces glass with solid surfaces.
- Thai tone marks keep sufficient line height.

## Thai and English localization

- i18next + react-i18next; resources live in `src/locales/{en,th}/common.json`.
- `src/i18n/languages.ts` resolves the initial language: a saved manual preference wins, otherwise the first supported browser language, otherwise Thai. A manual choice is never overwritten by browser detection.
- Language changes update `<html lang>` and persist to `localStorage`; signed-in members also sync `user_preferences.language`.
- Every user-facing string, `aria-label`, title, and placeholder is a key present in both locale files.
- Never size a control for one language. Test the longest Thai label.
- User-supplied content (URLs, usernames, titles) is never translated.

## Theme behavior

- `useTheme()` is the only controller. Values: `light`, `dark`, `system`.
- The pre-paint theme initializer (`public/theme-init.js`, inlined into `index.html` at build time) applies the stored/system theme and updates `meta[name="theme-color"]`.
- System mode follows `prefers-color-scheme` and reacts to OS changes.
- Members sync the preference through `/api/preferences/theme`; guests keep it in `localStorage` under `thepaste:theme`.
- Pages never set `data-theme` directly and never assume one palette.

## Motion

Use transitions for repeatable interactions and short entrances for route/dialog changes. Never use `transition: all`, `scale(0)`, `ease-in` on UI, or animation on keyboard-initiated/high-frequency actions. The full motion language is in [../DESIGN.md](../DESIGN.md).

## Related documents

- [../DESIGN.md](../DESIGN.md)
- [../COMPONENT_GUIDELINES.md](../COMPONENT_GUIDELINES.md)
- [../FRONTEND_RULES.md](../FRONTEND_RULES.md)
- [../I18N.md](../I18N.md)
