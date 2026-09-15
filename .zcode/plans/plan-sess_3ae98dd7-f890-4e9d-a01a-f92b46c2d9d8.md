# Redesign — "Reef Aurora" Gradient Studio

A complete visual rebuild of the Product Lister web app. **Core concept, routes, API, business logic, and the upload-wizard flow stay identical** — only the presentation layer (tokens, fonts, components, chrome, page compositions, motion) changes. The existing warm-ecru/yellow/Obsidian look is fully replaced.

## Design DNA (final)
- **Aesthetic:** Vibrant Gradient Studio — glassmorphic cards, animated gradient-mesh atmosphere, colorful per-tool accents, bouncy spring micro-interactions.
- **Palette — "Reef Aqua":**
  - Brand gradient: `#06B6D4 → #14B8A6 → #10B981` (cyan→teal→emerald)
  - Light canvas `#F4FBFB` · glass card `rgba(255,255,255,.72)+blur` · ink `#07292B`
  - Solo accents: cyan `#06B6D4` · violet `#8B5CF6` (contrast) · amber `#F59E0B`
  - Dark variant: teal-black `#061A1C` + brighter aqua glows
- **Fonts:** Space Grotesk (display/headings) + Inter (body) + JetBrains Mono (tabular data/numbers). Loaded via `next/font`.
- **Theme:** Light-first; dark toggle preserved and redesigned.

## Hard contracts preserved (non-negotiable)
1. Every Shopify mutation keeps explicit user confirmation (Modal→Dialog).
2. Wizard reducer/context, all API routes, `shopify-client.ts`, auth, role-gating — untouched.
3. The `web/components/ui/index.ts` **named exports stay the same** (Button, Input, Card, Modal, Toast, Tabs, …) so feature files keep compiling while internals become shadcn/Radix-based.
4. Keep a11y: focus rings, `aria-*`, reduced-motion kill-switch, 44px touch targets, 16px mobile inputs.
5. Tabular-nums for numbers/prices/timers.

---

## Phase 0 — Foundation & dependencies
**Add deps** (`web/package.json`): Radix primitives (`@radix-ui/react-dialog`, `-dropdown-menu`, `-tooltip`, `-tabs`, `-select`, `-switch`, `-checkbox`, `-label`, `-avatar`, `-separator`, `-scroll-area`), `class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css`, `lucide-react` (already present). `framer-motion` stays.
**New files:**
- `web/components.json` — shadcn config for Tailwind v4 (style: default, css var theming, `@/components` + `@/lib/utils` aliases).
- `web/lib/utils.ts` — `cn()` helper.
**Rewrite `web/app/globals.css`:**
- `:root` (light) + `html.dark` Reef Aqua tokens (recolor all `--bg-*`, `--text-*`, `--border-*`, `--accent-*`, `--status-*`, glass, shadows, glows).
- Tailwind v4 `@theme inline` block mapping shadcn semantic tokens (`--color-background/foreground/card/primary/secondary/muted/accent/ring/border/…`) to the Reef Aqua vars → so `bg-card`, `text-foreground`, `bg-primary` etc. resolve to our palette.
- New gradient utilities: `.brand-gradient`, `.gradient-border` (conic/linear ring), `.glass-aurora`, `.text-brand-gradient`, mesh keyframes (`aurora-drift`, `gradient-shift`, `shimmer`), bouncy `@keyframes`.
- Keep structural tokens (spacing, radius, z, motion vars, mobile-density `@media ≤640`, safe-area utils, reduced-motion switch, scrollbar) — recolored.

## Phase 1 — Motion system rewrite
**Rewrite `web/lib/motion.tsx`** (keep all named exports: `fadeIn`, `fadeInUp`, `stagger`, `modalVariants`, `backdrop`, `pageTransition`, `hoverLift`, `gridContainer`, `listRow`):
- Switch to **spring physics** for entrances/interactions (the v1 ease-out-only ban is superseded by the new bouncy aesthetic); keep reduced-motion fallback.
- Add: `springPop`, `magneticHover`, `gradientPan`, shared-`layoutId` transition helpers, richer `stagger` (spring cascade).

## Phase 2 — Design-system primitives (shadcn/Radix, same export names)
Rewrite `web/components/ui/*` keeping the barrel API in `index.ts`. Internals become shadcn + Radix + CVA, themed to Reef Aqua with glass + gradient accents:
- `Button` (variants: primary=brand-gradient, secondary=glass, ghost, danger, outline; sizes; loading; icon) → CVA.
- `Card` (glass surface + optional gradient border / glow).
- `Input`, `Textarea`, `Label`, `Select` (Radix), `Checkbox` (Radix), `Switch` (replaces `Toggle`), `Badge`, `Tag`, `StatusPill`, `Skeleton`, `Spinner`, `EmptyState`.
- `Modal`→Radix `Dialog` (same `<Modal open title onClose>` API kept; animated with new springs).
- `Tooltip` (Radix), `Tabs` (Radix, gradient active indicator with `layoutId`).
- `Toast` (keep custom provider/`useToast` API — restyled glass toast; swap visuals, not the hook contract).
- `FileDropZone`, `FileInfoDisplay`, `HelpTips`, `VirtualTable` — restyled.
- **New:** `Sheet` (mobile drawer, Radix), `Avatar`, `Separator`, `ScrollArea`, `DropdownMenu` (for future user menu).

## Phase 3 — Atmosphere + app chrome
- **New `web/components/ui/AuroraBackground.tsx`** — fixed, pointer-events-none animated gradient-mesh field: slow-drifting blurred blobs (cyan/teal/emerald + a violet & amber accent), respects reduced-motion. THE signature backdrop.
- **`web/app/layout.tsx`** — load Space Grotesk + JetBrains Mono via `next/font` (CSS vars `--font-display`, `--font-mono`; Inter stays `--font-inter`). Mount `<AuroraBackground/>`. Keep dark-mode anti-flash script + `<ToastProvider>`.
- **`AppShell.tsx`** — glass gradient sidebar with `layoutId` spring active-indicator; gradient brand mark; redesigned avatar/role chip; header becomes a floating glass bar.
- **`NavLinks.tsx`** — mobile drawer → Radix `Sheet` (glass slide-in).
- **`ThemeToggle.tsx`** — glass pill, animated sun↔moon.
- **`AnimatedLayout.tsx`** — keep, wire to new motion variants; `AnimatedMain`/`AnimatedSection` spacing unchanged.

## Phase 4 — Key pages (the showcase)
- **`/login`** — full Aurora background, floating glass auth card, animated gradient brand mark, spring entrance.
- **`/home` (bento launcher)** — gradient-glass tiles; **each tool gets its own signature gradient** (Upload=reef, Colors=rainbow-swatch, Duplicate=violet, Collections=amber, Images=cyan, Customers=emerald, Admin=ink); animated gradient borders, hover lift+glow, spring stagger, keep signature motifs (swatches/flow/grid) recolored; keep role filtering.
- **Wizard `/dashboard`:**
  - `Stepper.tsx` — gradient progress fill (spring), animated step nodes with `layoutId`, keep desktop bar + mobile bottom pill.
  - `StepUpload` / `StepValidate` / `StepUploadShopify` (+`VariantRow`/`PublishProgress`) / `StepResults` — restyled: glass cards, gradient dropzone state, animated result list, keep confetti (recolor burst to reef palette).

## Phase 5 — Feature pages restyle pass
`/duplicate`, `/collections`, `/colors`, `/graphic`, `/customer-tagger`, `/admin` and their feature components — these auto-cascade from new tokens + primitives. Targeted gradient flourishes (page headers, key CTAs, empty states) to match the system. Logic unchanged.

## Phase 6 — Verify & document
- `next build` + `tsc --noEmit` clean; `npm test` (jest) green.
- Manual pass: light + dark, mobile (≤640) + desktop, keyboard/focus, reduced-motion.
- Update `DESIGN.md` to the new "Reef Aurora" contract (supersedes v1 ecru/yellow bans — gradients & spring motion are now in).
- Commit on a fresh branch `redesign/v3-reef-aurora` (master is clean; branch first per repo rules).

## What you will NOT see
The old ecru canvas, yellow `#F0C61E` accents, warm dot-grid, flat Obsidian dark, and minimal ease-out-only motion. Gone.

## File impact summary
- **Rewritten (~25):** `globals.css`, `layout.tsx`, `motion.tsx`, `AppShell`, `NavLinks`, `ThemeToggle`, `AnimatedLayout`, `Stepper`, all `ui/*` primitives, `login/page`, `home/page`, the 4 wizard steps.
- **New (~8):** `components.json`, `lib/utils.ts`, `ui/AuroraBackground`, `ui/Sheet`, `ui/Avatar`, `ui/Separator`, `ui/ScrollArea`, `ui/DropdownMenu`.
- **Light touch (~12):** feature pages + components (restyle via tokens + targeted flourishes).
- **Untouched:** all `app/api/*`, `lib/shopify-client.ts`, `lib/product-payload.ts`, `lib/auth.ts`, `context/wizard.tsx`, `lib/nav-items.tsx`, `lib/excel.ts`.