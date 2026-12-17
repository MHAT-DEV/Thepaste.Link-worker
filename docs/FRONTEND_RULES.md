# Frontend Rules

These rules are mandatory for every human contributor and AI agent that changes
the thePaste.link frontend. They exist so a feature can never quietly fork the
design system.

## Read first

1. `docs/DESIGN.md` - identity, tokens, materials, motion, standards.
2. `docs/COMPONENT_GUIDELINES.md` - component APIs and composition.
3. `AGENTS.md` - repository and platform instructions.

## The ten rules

1. **Read the design docs before touching frontend code.** If a change
   contradicts them, update the docs and the system first.
2. **Reuse shared components.** Search `src/components/ui/` and the domain
   components before writing anything new.
3. **Use centralized tokens.** Colors, materials, shadows, radii and control
   heights come from `src/styles/index.css` and `src/lib/ui.ts` - never a raw
   hex value, arbitrary shadow, or one-off border/padding recipe.
4. **No arbitrary values when a token exists.** `shadow-[var(--shadow-card)]`,
   `bg-surface`, `text-danger`, `min-h-11`, `rounded-panel`. Arbitrary values
   are allowed only for layout measurements (grid tracks, max widths in `ch`,
   clamp typography) and documented dynamic geometry.
5. **No duplicate components.** Page-specific copies of buttons, badges,
   banners, tabs, dialogs or fields are rejected in review.
6. **Preserve responsive behavior.** Check 320px, 640px, 1024px and 1440px. No
   horizontal overflow, no clipped controls, no overlapping dialogs.
7. **Support Light, Dark and System.** Every new surface must be checked in both
   palettes. Never set `data-theme` from a page. Never hardcode light-only or
   dark-only colors.
8. **Support Thai and English.** Every string is an i18next key present in both
   `src/locales/en/common.json` and `src/locales/th/common.json`. Never size a
   control around one language. Keep Thai tone-mark line heights.
9. **Respect accessibility, reduced motion and reduced transparency.**
   Focus-visible, labels, `aria-invalid`/`aria-describedby`,
   `role="status"`/`role="alert"`, 44px touch targets, movement removed under
   `prefers-reduced-motion`, glass replaced with solid surfaces under
   `prefers-reduced-transparency`.
10. **Verify existing pages after changing shared components.** A shared change
    is not done until the affected routes are re-checked.

## Hard boundaries

- Do not change backend business logic, API contracts, D1 schema or data,
  Cloudflare bindings, authentication or authorization rules, visibility or
  permissions to make a visual change easier.
- Do not remove a feature, route or user data as part of a redesign.
- Do not introduce external fonts, images, CSS frameworks or animation
  libraries. The stack is React 19, Tailwind v4, i18next, lucide-react.
- Do not add inline styles. Dynamic geometry (for example a progress bar width or
  a tab indicator index) is the only exception and must be justified.
- Do not use `transition: all`, `scale(0)` entrances, `ease-in` on UI, or
  animations on keyboard-initiated/high-frequency actions.
- Do not exceed the glass budget: one primary glass surface per view, glass only
  on chrome and overlays, never nested glass.
- Do not commit generated assets or change production data.

## Required verification

Run from the repository root:

```bash
npm run typecheck
npx vitest run
npm run build
```

Then verify in a browser:

- `/` with all three workspace tabs;
- one creation flow per service (link, text share, bio);
- `/links`, `/pastes`, `/bio/manage` and the four dashboard routes;
- `/feedback`, `/feedback/new`, `/feedback/mine`, one detail page;
- `/docs`, one guide, `/docs/faq`, `/docs/security`;
- `/login`, `/register`, one protected redirect;
- `/p/:id` and `/u/:username`;
- `/appeal` and one appeal form;
- a short link countdown and password interstitial;
- `404`.

For each: desktop and 320px, Light and Dark, Thai and English. Check keyboard
focus, dialog Escape/restore, empty/error states, long URLs and long Thai text.
Do not claim visual verification without actually looking at the rendered page.

## Review checklist

- [ ] Uses tokens and shared components
- [ ] No duplicated style strings
- [ ] No new dependency
- [ ] Both themes
- [ ] Both languages
- [ ] 320px and desktop
- [ ] Keyboard and focus
- [ ] Reduced motion and reduced transparency
- [ ] Loading/empty/error/disabled states
- [ ] Glass budget respected
- [ ] Typecheck, tests and build pass
- [ ] Affected routes re-checked
