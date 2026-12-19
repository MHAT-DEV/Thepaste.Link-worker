# thePaste.link Design System

Authority: this document defines the visual language of thePaste.link. Every
frontend change must follow it. `docs/COMPONENT_GUIDELINES.md` covers component
APIs and `docs/FRONTEND_RULES.md` covers the contributor checklist.

## 1. Identity

**Concept: Lumen Glass.** thePaste.link is an intelligent workspace: a
midnight canvas lit by soft violet and cyan light, with layered translucent
surfaces floating over it. The interface should feel expensive, precise and
technological without becoming a game HUD or a generic gradient dashboard.

The system is:

- **Dark-first, not dark-only.** The dark palette is the flagship; the light
  palette is designed separately as porcelain and ink, not an inversion.
- **Material, not decoration.** Glass appears on chrome and overlays (header,
  dialogs, popovers, primary sheets); content surfaces stay legible and mostly
  opaque.
- **Soft geometry.** Controls are 12px, cards 16px, panels 24px, chips and
  actions are pills. Nothing is square by accident.
- **One signal.** A single violet-to-cyan brand gradient marks identity,
  selection and emphasis. It is not wallpaper.
- **Typographic contrast.** Anuphan carries Thai and Latin; JetBrains Mono
  carries identifiers, codes, URLs and metadata.
- **Thai and English together.** No layout assumes English lengths.

Principles, in priority order:

1. **One product.** Every route shares the same tokens, components and rhythm.
2. **Light is material.** Ambient gradients and translucency create depth; they
   never reduce contrast.
3. **Semantic color.** A color means something. Brand is not an error color.
4. **Content is the hero.** Effects sit behind and around content, never on top
   of it.
5. **Motion explains, never delays.** Interaction feedback stays under 300ms;
   entrances are short and quiet.
6. **Honest states.** Loading, empty, error and disabled states are designed.
7. **Accessible by default.** Keyboard focus, reduced motion, reduced
   transparency, Thai tone marks and contrast are baseline requirements.

## 2. Design tokens

Tokens are CSS custom properties in `src/styles/index.css`, exposed to Tailwind
v4 through `@theme inline`. Components consume the generated utilities
(`bg-surface`, `text-muted`, `border-line`, ...); they never hardcode a hex
value. Theme switching sets `data-theme="light|dark"` on `<html>`.

### 2.1 Color

| Token | Light | Dark | Role |
|---|---|---|---|
| `--paper` | `#f5f6fc` | `#06070f` | Page canvas |
| `--surface` | `#ffffff` | `#0c0e1b` | Cards, controls, sheets |
| `--surface-2` | `#eef0fa` | `#121528` | Hover fill for neutral surfaces |
| `--sunken` | `#e7eaf6` | `#04050b` | Inset areas, disabled fills |
| `--ink` | `#151827` | `#f3f4fb` | Primary text |
| `--muted` | `#4d5268` | `#a7abc4` | Secondary text |
| `--subtle` | `#646b84` | `#8085a0` | Placeholder and tertiary text |
| `--line` | `#dde1f0` | `#20243c` | Dividers and quiet borders |
| `--line-strong` | `#b7bdd6` | `#343a5c` | Content borders on non-interactive blocks |
| `--brand` | `#5749d6` | `#8b7cff` | Primary action, links, brand mark |
| `--brand-strong` | `#4536bd` | `#a99bff` | Brand hover |
| `--brand-soft` | `#ecebff` | `#1b1a3d` | Brand-tinted fill |
| `--on-brand` | `#ffffff` | `#0a0817` | Text on brand |
| `--accent` | `#c9f3fb` | `#67e8f9` | Controlled cyan highlight |
| `--on-accent` | `#043642` | `#04242b` | Text on accent |
| `--mint` | `#e6f7f4` | `#102a33` | Quiet teal fill |
| `--focus` | `#4f46e5` | `#7dd3fc` | Focus ring, always distinct from brand |
| `--success` | `#15803d` | `#4ade80` | Success text/icon |
| `--success-strong` | `#166534` | `#86efac` | Success emphasis |
| `--success-soft` | `#dcfce7` | `#10281c` | Success banner fill |
| `--warning` | `#854d0e` | `#fbbf24` | Warning text/icon |
| `--warning-soft` | `#fef3c7` | `#2c230b` | Warning banner fill |
| `--danger` | `#be123c` | `#fb7185` | Errors, destructive actions |
| `--danger-strong` | `#9f1239` | `#fda4af` | Danger hover |
| `--danger-soft` | `#ffe4e6` | `#2f111a` | Error banner fill |
| `--on-danger` | `#fff7f7` | `#240910` | Text on solid danger |
| `--info` | `#0369a1` | `#7dd3fc` | Informational text/icon |
| `--info-soft` | `#e0f2fe` | `#0d2333` | Informational banner fill |
| `--overlay` | `rgb(12 14 30 / 0.45)` | `rgb(2 3 10 / 0.72)` | Dialog backdrop |

Color rules:

- **Errors and destructive intent use `danger`, never `brand`.**
- Success uses `success`/`success-soft`; warnings use `warning`; neutral notes
  use `brand` as a left rule.
- `accent` is a highlight, not a text color on light surfaces. Pair it with
  `on-accent`.
- Never invent a color for one page. Add a semantic token here first.

Measured WCAG contrast (normal text needs 4.5:1):

| Pair | Light | Dark |
|---|---|---|
| `ink` on `surface` | 17.62 | 17.49 |
| `muted` on `surface` | 7.71 | 8.47 |
| `subtle` on `surface` | 5.28 | 5.28 |
| `brand` on `surface` | 6.31 | 5.87 |
| `on-brand` on `brand` | 6.31 | 6.06 |
| `danger` on `danger-soft` | 5.24 | 6.42 |
| `success` on `success-soft` | 4.57 | 8.98 |
| `warning` on `warning-soft` | 6.15 | 9.30 |
| `info` on `info-soft` | 5.17 | 9.65 |

### 2.2 Typography

| Role | Class | Use |
|---|---|---|
| Display | `text-4xl sm:text-5xl lg:text-6xl`, 600, `-0.045em` | Landing and hero titles |
| Page title | `text-3xl sm:text-4xl`, 600, `-0.035em` | One `h1` per route |
| Section | `text-2xl`, 600, `-0.025em` | Major sections |
| Card | `text-lg`, 600, `-0.015em` | Card and list titles |
| Body | `text-base`, 400, 1.65 | Paragraphs |
| Small | `text-sm`, 400 | Supporting copy, metadata |
| Hint | `text-xs`, 400, 1.6 | Limits, validation hints |
| Mono meta | `font-mono text-[0.7rem]`, 500, `0.12em` | Codes, references, timestamps |
| Code | `font-mono text-sm`, 1.7 | URLs, editors, code blocks |

Anuphan Variable is the only interface family; JetBrains Mono is reserved for
machine text. Thai headings use `line-height: 1.35` and slightly tighter
tracking so tone marks never clip. Body line length stays under 80 characters
(`max-w-[62ch]` to `72ch`).

### 2.3 Spacing

4px base. Approved steps: 1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 24.
Page rhythm is `space-y-8` mobile and `space-y-10` desktop. Card padding is
`p-5` mobile and `sm:p-7`/`sm:p-8` desktop. Section padding is `py-16` to `py-24`;
do not use `h-screen` for hero sections (`min-h-dvh` when full height is
required).

### 2.4 Radius

| Token | Value | Use |
|---|---|---|
| `rounded-control` | 12px | Inputs, buttons, small blocks |
| `rounded-card` | 16px | Cards, alerts, popovers, code blocks |
| `rounded-panel` | 24px | Page panels, dialogs, major sheets |
| `rounded-pill` | 9999px | Actions, chips, tabs, badges |
| `rounded-full` | 9999px | Avatars and status dots |

Public Bio themes may use their own radii (documented exception).

### 2.5 Elevation

| Token | Use |
|---|---|
| `--shadow-control` | Buttons, inputs, small raised rows |
| `--shadow-card` | Standard cards and list items |
| `--shadow-sheet` | Primary creation sheets and workspace hero |
| `--shadow-popover` | Menus, dropdowns, popovers |
| `--shadow-dialog` | Modals and full overlays |
| `--shadow-nav` | Sticky navigation |
| `--shadow-glow` | Brand emphasis on hover or selected action |
| `--shadow-inset` | Top hairline inside controls |

Elevation is soft ambient light with a cool cast, never a hard offset block.
Do not stack more than two elevation tokens on one element.

### 2.6 Materials and blur

| Token | Light | Dark |
|---|---|---|
| `--glass-fill` | `rgb(255 255 255 / 0.72)` | `rgb(12 14 27 / 0.58)` |
| `--glass-fill-strong` | `rgb(255 255 255 / 0.86)` | `rgb(12 14 27 / 0.78)` |
| `--glass-border` | `rgb(183 189 214 / 0.55)` | `rgb(52 58 92 / 0.55)` |
| `--glass-highlight` | `rgb(255 255 255 / 0.9)` | `rgb(255 255 255 / 0.07)` |
| `--glass-blur` | `18px` | `22px` |

Glass is a four-part material: translucent fill, backdrop blur with
saturation, a brighter hairline edge, and layered depth (outer shadow + inset
top highlight). Utilities: `.glass`, `.glass-strong`, `.glass-nav`.

Glass budget:

- Allowed: sticky header, dialogs, popovers/dropdowns, the workspace hero,
  auth card, status sheet, share panel.
- Not allowed: long scrolling content, every card in a list, nested glass
  inside glass, text atlases or code editors.
- Always provide `@supports not (backdrop-filter: blur(1px))` and
  `prefers-reduced-transparency` fallbacks (already in `index.css`).

### 2.7 Gradients

| Token | Use |
|---|---|
| `--gradient-brand` | Brand mark, selection, signal bars |
| `--gradient-sheen` | One hairline at the top of a primary sheet |
| `--gradient-ambient` | Fixed page background light |

Radial ambient orbs are allowed only as `aria-hidden` decorative layers behind
content, with a blur token and no text on top. Never put a gradient on body text.

### 2.8 Motion

| Token | Value | Use |
|---|---|---|
| `--motion-press` | 120ms | Press feedback |
| `--motion-fast` | 160ms | Hover, popover, small state changes |
| `--motion-base` | 220ms | Panel and tab content |
| `--motion-slow` | 320ms | Tab indicator, larger movements |
| `--motion-enter` | 420ms | Page and dialog entrance |
| `--motion-ambient` | 52s | Background drift |
| `--ease-out-strong` | `cubic-bezier(0.16, 1, 0.3, 1)` | Entrances, most UI |
| `--ease-in-out-strong` | `cubic-bezier(0.77, 0, 0.175, 1)` | On-screen movement |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Drawers and sheets |
| `--ease-spring` | `cubic-bezier(0.34, 1.36, 0.64, 1)` | Tab indicator only |

### 2.9 Layering

| Token | Value | Use |
|---|---|---|
| `--z-sticky` | 20 | Header |
| `--z-dropdown` | 30 | Menus and popovers |
| `--z-overlay` | 40 | Backdrops |
| `--z-dialog` | 50 | Dialogs |
| `--z-toast` | 60 | Toasts |

### 2.10 Breakpoints

Tailwind defaults: `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px,
`2xl` 1536px. The shell is `max-w-[76rem]` with `px-5 sm:px-8 lg:px-10`.
Mobile design starts at 320px.

## 3. Application shell

- Header: sticky glass bar with a contained inner row. Desktop navigation is a
  row of pills with an active `brand-soft` state; the account cluster sits on the
  right. Mobile uses a disclosure sheet under the bar with 44px rows, Escape to
  close, route-change close, and focus return to the toggle.
- Main: the only vertical page padding lives in `App.tsx`; pages own their
  internal rhythm.
- Footer: quiet hairline, tagline with a gradient signal, links and legal line.
- Dashboard: sidebar card at `lg`, horizontally scrollable pill row below.
- Docs: sidebar, article column and table of contents; the TOC collapses into a
  `<details>` below `xl`.

## 4. Components

The component inventory, APIs and composition patterns live in
`docs/COMPONENT_GUIDELINES.md`. Visual constants live in `src/lib/ui.ts`.

## 5. Themes

- `ThemePreferenceSync` and `useTheme` are the only controllers. Valid values:
  `light`, `dark`, `system`.
- System mode follows `prefers-color-scheme`; a manual choice always wins.
- The preference is stored in `localStorage` under `thepaste:theme` and synced to
  the account for members.
- The pre-paint theme initializer (`public/theme-init.js`, inlined into
  `index.html` at build time) applies the theme and updates
  `meta[name=theme-color]` (`#f5f6fc` light, `#06070f` dark) to prevent a flash.
- Pages never set `data-theme` and never hardcode light-only or dark-only colors.
- Test both palettes for every surface, especially translucent ones.

## 6. Responsive behavior

- Every route must hold at 320px, 640px, 1024px and 1440px without horizontal
  overflow, clipped controls, overlapping dialogs or unreadable text.
- Long URLs, hashes, Thai/Latin mixed strings: `break-all`/`break-words` or
  `overflow-x-auto` on the container, never on the page.
- Tables and code blocks scroll inside their own wrapper.
- Touch targets are at least 44px for primary controls.
- Prefer fluid `minmax(0, 1fr)` grid tracks over fixed widths.
- Test with the longest Thai label, not only English.

## 7. Internationalization

- Every visible string is an i18next key present in both
  `src/locales/en/common.json` and `src/locales/th/common.json`.
- No hardcoded English in components, including `aria-label`, titles and
  placeholders.
- Never size a control for one language. Use `min-h`, flexible widths and
  wrapping.
- Thai needs more line height; rely on the `:root[lang='th']` heading rule.

## 8. Accessibility

- WCAG 2.2 AA minimum: 4.5:1 body text, 3:1 large text and non-text UI.
- Focus: 2px `focus` ring with 2px offset; inputs also get a brand border and a
  soft ring.
- Every control has a label; errors use `aria-invalid` and `aria-describedby`;
  status messages use `role="status"`, errors `role="alert"`.
- The dialog primitive owns the focus trap, Escape policy and focus restore.
- Do not remove outlines. Do not animate keyboard-initiated navigation.
- Respect `prefers-reduced-motion` and `prefers-reduced-transparency`.

## 9. Motion

The motion language is **quiet precision**:

- One page entrance (`tp-page-enter`, 420ms fade-up), not per-section reveals.
- Workspace tab panels replay a 220ms fade-up each time one becomes visible.
- Tab indicator slides between equal slots over 320ms with the spring curve.
- Dialogs: overlay fade 160ms + panel scale from `0.97` and 8px rise over 240ms.
- Popovers and menus: 160ms fade + 6px rise + `scale(0.98)`, origin at trigger.
- Hover: color, border and at most a 2px lift (`hover-lift`), only on real
  pointers.
- Press: `scale(0.98)` for 120ms on buttons.
- Ambient: a 52s background drift of the fixed gradient layer; opacity-only
  glow pulses elsewhere.
- Never use `transition: all`, never animate width/height/top/left for UI,
  never use `scale(0)`, never use `ease-in` on entrances.
- Reduced motion: movement is removed, color/opacity feedback stays.

## 10. Exceptions

1. **Public Bio pages** keep the user's chosen theme palettes and their own
   rounded/shadowed language (`.bio-*` in `index.css`). The editor and
   management UI follow Lumen Glass.
2. **The standalone countdown/password interstitial** (`public/countdown.css`)
   mirrors the tokens but loads without the React app.
3. **Docs prose** (`.docs-prose`) is a long-form reading surface: it uses the
   same tokens with a wider measure and quieter borders.

## 11. Governance

- Change a token in `src/styles/index.css` first, then `src/lib/ui.ts`, then
  components. Update this document in the same change.
- A new visual idea needs a role, a light value, a dark value and a rule.
- Run `npm run typecheck`, `npx vitest run` and `npm run build`; then verify the
  routes listed in `docs/FRONTEND_RULES.md` in a real browser, both themes and
  both languages.
