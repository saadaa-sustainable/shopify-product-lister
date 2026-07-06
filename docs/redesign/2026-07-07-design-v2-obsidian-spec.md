# Design v2 — "OBSIDIAN FLIGHT-DECK" specification

Status: ACTIVE contract for the v2 rebuild. Every component refactor MUST
follow this document exactly. Revert path: [`REVERT.md`](./REVERT.md).

## 0. Concept

Mission-control instrument panel for merchandising ops. Precision, depth,
restraint. Cool graphite ("obsidian") dark theme + porcelain light theme.
One accent per brand — **ember orange** (saadaa), **verdigris teal** (weave) —
never the old ecru/yellow/sage palette. Data wears a monospace face with
tabular numerals. Panels carry HUD corner ticks. Motion is spring-physical,
staggered, and always interruptible. Every Shopify mutation is gated by an
explicit confirmation dialog and accompanied by live progress UI.

## 1. Typography

Loaded in `web/app/layout.tsx` via `next/font/google` (self-hosted at build,
zero runtime fetch):

| Var | Font | Use |
|---|---|---|
| `--font-display` | Space Grotesk | h1/h2, panel titles, big numbers' labels |
| `--font-body` | Manrope | body, buttons, forms |
| `--font-mono` | JetBrains Mono | counts, SKUs, IDs, statuses, micro-labels, table numerics |

Rules:
- Display headings: `font-family: var(--font-display)`, weight 600–700,
  `letter-spacing: -0.02em`, `text-wrap: balance`.
- Micro-labels (the v2 signature): class `.microlabel` — mono, 10–11px,
  uppercase, `letter-spacing: 0.14em`, `--text-tertiary`. Use for card
  eyebrows, table headers, status captions.
- All numeric data: `.mono-num` (mono + `font-variant-numeric: tabular-nums`).
- Body max width for prose: `max-w-[65ch]`.

## 2. Color tokens

All v1 variable names are preserved with new values (compat guarantee), plus
new tokens. Neutrals are shared across brands; only accent family changes.

### Light — "Porcelain" (`:root`)
- `--bg-base: #EEF0F4` · `--bg-surface: #F7F8FA` · `--bg-ecru: #E4E7ED` (raised tint)
- `--bg-page-alt: #EAECF1` · `--bg-muted: #E2E5EB` · `--bg-white: #FFFFFF`
- text: `--text-primary: #0D1117` · `--text-charcoal: #1B212B` · `--text-mid: #38404E`
  · `--text-secondary: #59637400` → `#596374` · `--text-tertiary: #8792A3`
- borders: `--border-primary: #D8DCE4` · soft `#E3E6EC` · mid `#C3C9D5` · strong `#9AA3B5`
- shadows: ink-tinted `rgba(13,17,23,…)`

### Dark — "Obsidian" (`html.dark`)
- `--bg-base: #0A0C10` · `--bg-surface: #10131A` · `--bg-ecru: #171B24`
- `--bg-page-alt: #0D1016` · `--bg-muted: #141822` · `--bg-white: #1A1F2A`
- text: primary `#F2F4F8` · charcoal `#DEE3EC` · mid `#B9C1CF` · secondary `#98A2B4` · tertiary `#6A7488`
- borders: primary `#242B38` · soft `#1A202B` · mid `#303948` · strong `#46516366` → `#465163`

### Brand accents
| Token | saadaa light | saadaa dark | weave light | weave dark |
|---|---|---|---|---|
| `--accent` (= `--accent-yellow`) | `#D6491F` ember | `#FF6A3D` | `#177B63` verdigris | `#2FBF9B` |
| `--on-accent` | `#FFF6F2` | `#20100A` | `#F2FBF8` | `#062019` |
| `--accent-text` | `#C24019` | `#FF7E57` | `#116850` | `#43CCA9` |
| `--accent-dim` (= `--accent-sand`) | `#B0421F` | `#D95A34` | `#156A56` | `#28A385` |
| `--accent-soft` | `rgba(214,73,31,.10)` | `rgba(255,106,61,.14)` | `rgba(23,123,99,.10)` | `rgba(47,191,155,.14)` |

Status (light / dark): success `#238B5B` / `#3FC98A` · warning `#B26E0E` /
`#E5A33C` · error `#CE3B33` / `#F26D64` · info `#2A6FB8` / `#5CA8EE`.
Old `--accent-purple/pink/indigo` remap to accent/info families — v2 allows
**one accent + status colors only**.

### New structural tokens
- `--ring: color-mix(in srgb, var(--accent) 55%, transparent)`
- `--grid-line`: blueprint grid stroke (`rgba` ink 4–6%)
- z-scale: `--z-header: 40; --z-stepper: 30; --z-overlay: 90; --z-modal: 100`
  (**never** hardcode 9998/9999 again)
- motion: `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`; `--dur-fast: 150ms;
  --dur-med: 260ms; --dur-slow: 420ms`

## 3. Surfaces & texture

- Body background: base color + fixed **blueprint grid** (48px cells,
  `--grid-line`) + **noise overlay** (inline SVG `feTurbulence` data-URI at
  ~3% opacity, `pointer-events: none`). Both via `body::before/::after`.
- `.panel` — canonical card: `--bg-surface`, 1px `--border-primary`,
  radius 14px, ink-tinted shadow, subtle top highlight
  (`inset 0 1px 0 rgba(255,255,255,.04)` dark / `.6` light).
- `.panel-hud` — adds **corner ticks** (the v2 signature): 2px accent-colored
  L-brackets at all 4 corners, drawn with a masked `::before` gradient — no
  extra DOM. Use on primary panels (one per view section max).
- `.glass-card` — kept as legacy alias ≈ `.panel` (+blur). Do not use in new code.
- `.spotlight` — cursor-tracked radial highlight; `FXLayer` sets `--mx/--my`.
  Use on interactive cards only.

## 4. Components (CSS classes)

- `.btn-primary` — accent fill, `--on-accent` text, radius 10px, mono-ish
  weight 600; hover: lift −1px + glow shadow `0 6px 24px var(--accent-soft)`;
  active: `scale(0.98)`; disabled: 45% opacity. Min-height 44px.
- `.btn-secondary` — surface + border; hover raises border to `--border-strong`.
- `.btn-ghost` — transparent → `--bg-muted` hover.
- `.btn-danger` — NEW: error fill, white text. Use for destructive confirms.
- `.input` — `--bg-white`, radius 10px, focus: accent border + 3px `--ring`.
- `.tag`, `.tag-success|warning|error|info` — square-ish (radius 6px), mono
  11px, uppercase optional.
- `.badge` — mono, square (radius 4px), no pill.
- `.header` — sticky, blur, bottom border + scanline: 1px accent gradient line
  (`linear-gradient(90deg, transparent, var(--accent), transparent)`) at 35% opacity.
- `.microlabel`, `.mono-num` — see §1.
- `.divider`, `.card`, `.card-muted` — kept, restyled.
- `.skeleton` — NEW shimmer (gradient sweep, 1.4s) replacing bare pulse.
- `.progress-track` / `.progress-fill` — 6px rail; fill = accent gradient with
  glow head. Used by ProgressOverlay and inline bars.

## 5. Iconography

**No emoji as UI icons.** Use `web/components/ui/icons.tsx` — in-house 24px
stroke set (1.75px stroke, `currentColor`, `strokeLinecap="round"`). Exports:
`IconUpload, IconFile, IconSearch, IconRocket, IconChart, IconCheck, IconX,
IconAlert, IconInfo, IconImage, IconCopy, IconTag, IconUsers, IconSettings,
IconSun, IconMoon, IconLogout, IconMenu, IconChevronDown, IconChevronRight,
IconArrowRight, IconTrash, IconPlus, IconRefresh, IconLoader, IconZap,
IconShield, IconLayers`. Each takes `size?: number` and `className?`.
`IconLoader` pairs with `.spin`.

## 6. Motion system (`web/lib/motion.tsx`)

`LazyMotion` provider retained. New exports — **use these, don't invent
per-file variants**:

```ts
export const spring = { type: 'spring', stiffness: 420, damping: 32, mass: 0.9 }
export const springSnappy = { type: 'spring', stiffness: 600, damping: 34 }
export const springSoft = { type: 'spring', stiffness: 220, damping: 28 }
export const easeOut = [0.22, 1, 0.36, 1]
export const fadeUp = { hidden: { opacity: 0, y: 14, filter: 'blur(4px)' }, visible: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.45, ease: easeOut } } }
export const fadeScale = …   // opacity 0/1 + scale .96/1
export const stagger = (delay = 0.06) => ({ hidden: {}, visible: { transition: { staggerChildren: delay, delayChildren: 0.05 } } })
export const listItem = …    // for table rows / result lines (y: 8, spring)
```

Rules:
- Entry: stagger + `fadeUp`. Exit: always `AnimatePresence` with reverse fade.
- Hover: physical (`whileHover={{ y: -2 }}`, `whileTap={{ scale: 0.97 }}`)
  with `spring`.
- Only animate `transform`/`opacity`/`filter`. Never width/height/top/left.
- Honor `prefers-reduced-motion` (global CSS kill-switch exists).
- Number displays animate via `<AnimatedNumber value={n} />`.

## 7. Mandatory UX contracts (the point of v2)

### 7.1 Confirmation before every Shopify mutation
`web/components/ui/ConfirmDialog.tsx`:

```tsx
<ConfirmDialog
  open={confirming}
  title="Publish 42 products to Shopify?"
  message="This writes to the LIVE saadaa store."
  details={[`42 products`, `3 images each`, `Store: saadaa.myshopify.com`]}
  confirmLabel="Publish 42 products"
  danger={false}            // true → red confirm button (deletes)
  loading={busy}
  onConfirm={run} onCancel={() => setConfirming(false)}
/>
```

Portal-rendered, spring pop-in, backdrop blur, Escape/backdrop cancel,
autofocus on confirm. **Every** flow that POSTs to `/api/shopify/*` (upload
rows, image upload/delete/reorder, duplicate products, apply customer tags,
new color launch) must interpose this dialog with real counts in the copy.
Read-only fetches (validate, search, check-duplicates) do NOT need it.

### 7.2 Progress during every batched write
`web/components/ui/ProgressOverlay.tsx`:

```tsx
<ProgressOverlay
  open={running}
  title="Publishing to Shopify"
  current={done} total={rows.length}
  phase={`Uploading ${currentSku}`}          // live line under the bar
  items={recent}                              // last N: { label, status: 'done'|'error'|'active' }
  startedAt={t0}                              // → live ETA + elapsed, mono
  onCancel={cancellable ? stop : undefined}
/>
```

Fixed portal overlay: big tabular-mono percentage (`AnimatedNumber`), spring
progress bar with glow head, scrolling item ticker, ETA. If a flow already has
its own progress UI, migrate it into this component — one progress language
app-wide. For sub-second single writes, buttons show inline `IconLoader` spin
+ disabled state instead.

### 7.3 Perceived zero-latency
- Every click answers within one frame: pressed scale, spinner, or optimistic
  state — no dead buttons.
- Data fetch gaps show `.skeleton` blocks shaped like the final layout.
- Empty states: designed (icon + microlabel + one-line hint + CTA), never blank.
- Errors: inline `.tag-error` + message, never `alert()`.

## 8. Layout rules

- `min-h-dvh` (not `min-h-screen`) on page shells.
- Content container: `max-w-[1280px] mx-auto` on wide views.
- Section vertical rhythm: 24/32px; bottom padding > top.
- Buttons pinned to card bottoms in card grids.
- z-index only via `var(--z-*)`.

## 9. Refactor commandments (for every agent touching a page)

1. **Zero logic changes.** State, handlers, fetch calls, wizard context,
   brand gating — byte-identical behavior (except adding §7 gates around
   existing mutation calls).
2. Replace emoji icons with `icons.tsx` equivalents.
3. Replace inline color literals & v1-only styling with tokens/classes above.
4. Keep `useBrand()` usage; accent comes from CSS vars automatically.
5. Add entry stagger (`AnimatedSection`/`fadeUp`) and `AnimatePresence` exits.
6. All counts/IDs/SKUs → `.mono-num`; eyebrows/table headers → `.microlabel`.
7. Wire ConfirmDialog + ProgressOverlay per §7 (mutations only).
8. Keep files' public props/exports identical.
9. No new npm dependencies. No Tailwind config changes.
10. TypeScript strict — file must compile; keep `'use client'` where present.

## 10. File map (v2 foundation — already built)

- `web/app/globals.css` — tokens + classes (this spec §2–4)
- `web/app/layout.tsx` — fonts, FXLayer, grid/noise host
- `web/lib/motion.tsx` — MotionProvider + variants (§6)
- `web/components/ui/icons.tsx` — icon set (§5)
- `web/components/ui/ConfirmDialog.tsx`, `ProgressOverlay.tsx`,
  `AnimatedNumber.tsx`, `FXLayer.tsx` (spotlight tracker)
- Shell: `AppHeader`, `NavLinks`, `Stepper`, `AnimatedLayout`, `ThemeToggle`,
  `BrandSwitcher`, `LogoutButton`, `ui/Card`, `ui/Skeleton`

Component quality bar: 21st.dev-grade polish, built in-house (no dependency
bloat). Optional: 21st.dev Magic MCP can be wired later for net-new components
— see suggestions list in the redesign report.
