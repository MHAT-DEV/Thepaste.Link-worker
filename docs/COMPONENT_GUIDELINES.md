# Component Guidelines

Read `docs/DESIGN.md` first. This file explains how the components are built
and how to use or extend them without forking the design system.

## 1. The layers

```
src/styles/index.css       tokens, materials, shared CSS surfaces
src/lib/ui.ts              canonical class strings (tokens -> Tailwind)
src/components/ui/*.tsx    reusable React primitives
src/components/<domain>/*  product components composed from both
```

- **Never** write a one-off border/shadow/padding combination in a page when a
  constant or primitive already covers it.
- Domain components may add layout classes (`grid`, `space-y-*`, widths), but
  visual treatment (border, background, shadow, text color, control height)
  comes from `src/lib/ui.ts`.
- Use the radius scale: `rounded-control` for controls, `rounded-card` for
  cards, `rounded-panel` for page-level sheets and dialogs, `rounded-pill` for
  actions and chips.

## 2. Style constants (`src/lib/ui.ts`)

| Export | Purpose |
|---|---|
| `panelClass` | Flat surface: hairline border, surface fill, no elevation |
| `sheetClass` | Raised surface with `--shadow-card` and a top sheen |
| `tapedSheetClass` | Primary glass sheet with `--shadow-sheet` (name kept for API compatibility; there is no tape) |
| `insetClass` | Grouped form/metadata well on `sunken` |
| `pageStackClass` | Standard page rhythm plus the route entrance |
| `staggerClass` | Opt-in staggered entrance for a short related group |
| `eyebrowClass` / `plainEyebrowClass` | Gradient-rule eyebrow / plain mono eyebrow |
| `pageTitleClass` / `displayTitleClass` / `sectionTitleClass` / `cardTitleClass` | Heading scale |
| `bodyTextClass` / `hintClass` / `monoMetaClass` | Text roles |
| `fieldClass` / `textareaClass` / `selectClass` / `labelClass` / `fieldErrorClass` / `fieldHintClass` / `checkboxClass` | Form controls |
| `buttonClass(variant, size, extra?)` | `primary`, `secondary`, `ghost`, `danger`, `danger-solid`; `sm`, `md`, `lg` |
| `primaryButtonClass` / `secondaryButtonClass` / `ghostButtonClass` / `dangerButtonClass` / `iconButtonClass` | Common presets |
| `badgeClass(tone, extra?)` | `neutral`, `brand`, `accent`, `success`, `warning`, `danger`, `info`, `outline` |
| `alertClass(tone)` | `error`, `success`, `warning`, `info`, `note` |
| `textLinkClass` / `quietTextLinkClass` | Inline links |

## 3. Primitives (`src/components/ui/`)

| Component | API | Notes |
|---|---|---|
| `Button` | `variant`, `size`, native button props | Defaults `type="button"`; pass `type="submit"` in forms |
| `Badge` | `tone`, span props | Status and labels only; pill geometry |
| `Alert` | `tone`, `title`, children | Error is `role="alert"`; others are polite status |
| `Panel` | `as`, `variant` (`flat`/`card`/`sheet`) | Semantic element via `as`; `card` is elevated, `sheet` is glass |
| `PageHeader` | `eyebrow`, `title`, `body`, `actions`, `size`, children | One h1 per route |
| `Field` | `label`, `htmlFor`, `hint`, `error`, `counter`, children | Wires ids: `<id>-hint`, `<id>-error` |
| `Input` / `Textarea` / `Select` | Native props | Apply the canonical control classes |
| `FieldError` | `id`, children | For errors outside a `Field` |
| `EmptyState` | `title`, `body`, `icon`, `action` | Empty, no results, not found; gradient icon tile |
| `Spinner` | `label`, `className` | `role="status"` |
| `TabList` | `items`, `activeId`, `onSelect`, `idPrefix`, `label` | Presentation only; page owns state and panels; sliding indicator |
| `Dialog` | `open`, `title`, `onClose`, `footer`, `pending`, `width` | Glass panel, focus loop, Escape/backdrop, scroll lock, focus restore |
| `StatusSheet` | `eyebrow`, `title`, `body`, `code`, `icon`, `tone`, `action`, `loading` | Route-level loading/error/not-found/expired |

## 4. Composition patterns

### Page

```tsx
<PageHeader
  eyebrow={t('feature.eyebrow')}
  title={t('feature.title')}
  body={t('feature.body')}
  actions={<Link className={buttonClass('primary', 'md')} to="...">...</Link>}
/>
<Panel variant="card">...</Panel>
<EmptyState ... />
```

Wrap the route in `pageStackClass` when the page owns the whole content area.

### Form field

```tsx
<Field label={t('form.url')} htmlFor="url" hint={error ? undefined : t('form.urlHint')} error={error}>
  <Input
    id="url"
    value={value}
    onChange={(event) => setValue((event.target as unknown as { value: string }).value)}
    aria-invalid={error ? true : undefined}
    aria-describedby={error ? 'url-error' : 'url-hint'}
  />
</Field>
```

On wide screens, pair related short fields in `grid gap-5 sm:grid-cols-2`;
keep the destination/primary field full width.

### List item

- `<li>` with `rounded-panel border border-line bg-surface p-5 shadow-[var(--shadow-card)]`
  and, when the whole row is clickable, `hover-lift group`.
- Title row: title + semantic badges.
- Metadata: `dl` with mono values for identifiers and localized dates.
- Actions: secondary buttons, danger for destructive, all wrapped and at
  least 44px for the primary action.

### States

- Loading: `Spinner` with the translated loading label.
- Error: `Alert tone="error"` plus a retry action when retrying is meaningful.
- Empty: `EmptyState` with one action.
- No results: `EmptyState` with a clear-search action.
- Disabled: 60% opacity, `cursor-not-allowed`, and an explanation nearby.

### Dialogs

- Use `Dialog` (or `ConfirmDialog` for destructive actions).
- Always provide a title; give the footer an explicit Cancel.
- Never dismiss while a request is pending.
- The dialog owns focus; do not add a second focus trap.
- Do not put another `backdrop-blur` surface inside a dialog.

### Glass

- Use `.glass-nav` for the header, `Dialog`/popover surfaces for overlays, and
  `.glass`/`tapedSheetClass` for at most one primary sheet per view.
- Never apply glass to a long scrolling region or to every card in a list.
- Always keep text on an opaque-enough fill; if the backdrop is busy, add a
  surface scrim under the text.

## 5. Domain components

| Area | Components | Notes |
|---|---|---|
| Auth | `AuthLayout`, `AuthField`, `FormBanner`, `UserMenu`, `ProtectedRoute` | `AuthLayout.primaryActionClass` re-exports the shared primary button |
| Links | `ShortenForm`, `ShortenResult`, `LinkManager`, `QuotaIndicator`, `CopyButton`, `ConfirmDialog` | Results stay inline; the form is replaced by the result |
| Pastes | `PasteComposer`, `PasteResult`, `PasteManager`, `PasteDetailView`, `CodeView`, `MarkdownContent`, `PasteDownloadButton` | User content is always React text, never HTML |
| Bio | `BioEditor`, `BioPreview`, `BioThemeControls` | Public theme classes are an exception documented in DESIGN.md |
| Feedback | `FeedbackForm`, `FeedbackBadges`, `FeedbackSummaryCard` | Status/priority/category tones are semantic |
| Docs | `DocsShell`, `DocsSidebar`, `DocsSearch`, `DocsMarkdown`, `DocsCodeBlock`, `ArticleFeedback` | Prose styling lives in `src/styles/docs.css` |
| Dashboard | `DashboardLayout` | Sidebar card at `lg`, scrollable pill row below |

## 6. Rules

1. Reuse before creating. Search `src/components/ui` and `src/lib/ui.ts` first.
2. A new variant belongs in the shared component, not a page-specific copy.
3. Keep existing component APIs when practical; add optional props instead of
   renaming.
4. Components must be theme-agnostic: tokens only, no `text-white`,
   `bg-black`, or hex values.
5. Components must be language-agnostic: no fixed widths tuned to English, no
   `whitespace-nowrap` on translatable labels.
6. Components must be touch-safe: 44px minimum for primary controls.
7. Motion must be interruptible (transitions, not keyframes) for anything that
   can be triggered repeatedly; reduced motion keeps feedback but drops movement.
8. Every interactive state needs focus-visible, hover, active and disabled.
9. Glass is a budget, not a default. One primary glass surface per view.
10. Round by role: control, card, panel, pill. Never mix two radii on the same
    element without a reason.

## 7. Adding a component

1. Confirm it is not a duplicate.
2. Add its class string to `src/lib/ui.ts` if it introduces a reusable visual
   treatment.
3. Create it in `src/components/ui/` with a small typed API.
4. Use it in at least two real places in the same change.
5. Document it in this file and in `docs/DESIGN.md` if it is a new standard.
6. Run typecheck, tests and a browser check in both themes and both languages.
