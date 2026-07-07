# DESIGN.md — Golden Hour Craft Contract (v3)

Authoritative design + craft rules for the current UI. Supersedes the v1
warm-ecru/yellow contract and the v2 "Obsidian Flight-Deck" spec entirely.
Hard constraint unchanged: **zero functionality change — presentation layer only.**

Every implementer and reviewer follows this file.

## Register

**Product.** Internal data tool (bulk Shopify uploader). Design serves clarity,
density, speed, and confidence — but v3 deliberately adds personality: a vibrant
gradient studio that still reads as an operator's tool. Effortless AND alive.

## Brand — "Golden Hour"

- Brand gradient: amber → gold → light gold (`#E8A020 → #F0C61E → #F5D93F`).
- Cream canvas `#F7F4EC`, warm ink `#1A1712`; dark variant candlelit `#171410`
  with brighter gold (`#F0AD2E / #F5CE3E / #FBE562`).
- **Ink-on-gold foreground rule:** the brand gradient is light — text/icons on it
  use ink via `--primary-foreground` (`#1A1712` light, `#171410` dark), never
  white. White foregrounds remain only on red/danger and imagery overlays.
- Contrast accents for per-tool identity: violet `#8B5CF6`, terracotta `#C2703D`,
  pink `#EC4899`, sky `#0EA5E9`.
- All tokens live in `web/app/globals.css` (`:root` + `html.dark`), including the
  shadcn semantic layer (`--background/--card/--primary/--ring/…`) and legacy
  compat aliases. Never hardcode hex in components — reference the vars.

## Atmosphere

- The signature backdrop is the **aurora field**: fixed, pointer-events-none,
  five slow-drifting blurred gradient blobs (`.aurora-bg` / `.aurora-blob`),
  mounted once in the root layout (`AuroraBackground`).
- Pages are transparent and float above it; opaque page backgrounds are a bug.
- Reduced motion freezes the blobs (global kill-switch in globals.css).

## Surfaces

- **Glass is the default surface** (`.glass-card` / `Card`): `--glass-bg` +
  16px blur + `--glass-border`. Use for cards, header, sidebar, modals, toasts.
- Gradient ring accents via `.gradient-border`; glow emphasis via `.aurora-glow`.
- Keep density: no nested cards; spacing + dividers preferred inside a card.

## Color

- Author any NEW color in the token file, both themes at once. Verify dark mode
  independently. Body text ≥ 4.5:1, large/secondary ≥ 3:1 in BOTH themes.
- Functional color (error/success/warning) always pairs with icon or text.
- Per-tool accents (home tiles + feature pages): Upload=brand gold gradient,
  Colors=rainbow swatch, Duplicate=violet, Collections=terracotta, Images/Graphic=bronze,
  Customers=deep green, Admin=ink.

## Typography

- **Space Grotesk** for display/headings (`--font-display`, h1–h4 by default),
  **Inter** for body (`--font-inter`), **JetBrains Mono** for tabular data
  (`--font-mono`). All via `next/font`.
- Hierarchy through scale + weight. Headings 600–700, body 400, labels 500.
- Tabular figures (`.tabular-nums`, often + `.font-mono`) for numbers, prices,
  counts, timers — prevents layout shift.
- Gradient text (`.text-brand-gradient`) is ALLOWED but rationed: one emphasis
  word/element per view, headings/brand only — never body text or labels.

## Motion — spring-first

- Entrances and interactions use **spring physics with gentle overshoot**
  (`springSoft` / `springPop` / `springSnappy` in `web/lib/motion.tsx`).
  The v1 "no bounce/overshoot" ban is superseded.
- Durations still bounded: micro ≤ 250ms perceived; larger transitions settle
  ≤ ~500ms. Exits are quick ease-out fades (no bounce on exit).
- Animate `transform` / `opacity` only. Shared-element transitions via
  framer-motion `layoutId` (nav active pill, stepper node).
- Stagger list/grid entrances 30–60ms/item; >24 items → fade the container once
  (`gridContainer`).
- Ambient motion budget: the aurora field + at most one animated gradient
  (`.brand-gradient-animated`) per view.
- Respect `prefers-reduced-motion` (global kill-switch — keep it).
- Animations interruptible; never block input.

## Components

- Primitives are shadcn/Radix + CVA, themed to Reef Aurora, exported under the
  SAME names from `web/components/ui/index.ts` (Button, Input, Card, Modal,
  Toast, Tabs, Toggle, …). Feature code imports the barrel — never restyle
  inline; fix the primitive.
- `Modal` wraps Radix Dialog (focus trap, ESC, scrim). `Toggle` wraps Radix
  Switch. `Sheet` is the mobile drawer.
- One primary CTA per screen (brand-gradient Button); secondary = glass.

## Forms & Feedback

- Visible labels; errors below field; validate on blur; focus first invalid
  field after failed submit.
- Loading → success/error on every async action; disable buttons while pending.
- Skeletons (`.shimmer`) for loads > ~300ms.
- Toasts: glass, auto-dismiss 3–5s, `aria-live="polite"`, never steal focus.
- **Every Shopify mutation keeps an explicit confirmation gate** (Modal/confirm
  step). Non-negotiable. Danger actions use the danger variant, spatially
  separated from the primary CTA.

## Accessibility (CRITICAL — non-negotiable)

- Visible focus rings (`:focus-visible` ring in `--ring` cyan). Never remove.
- `aria-label` on icon-only buttons; sequential headings; keyboard reachable.
- Touch targets ≥ 44px (compact 36px `sm` only for dense desktop secondary
  actions); mobile inputs ≥ 16px font (global rule).
- Color never the only signal.

## Performance

- `LazyMotion` + `domAnimation`; reuse shared variants.
- Aurora blobs are CSS-animated (compositor-only transforms), `will-change:
  transform`, no JS.
- Blur is expensive: glass surfaces stay large and few; don't glass every row.
- Virtualize lists ≥ 50 items (VirtualTable). Code-split heavy modals.

## Absolute bans

- Opaque full-page backgrounds that hide the aurora field.
- Old palettes: ecru/yellow `#F0C61E` v1, Obsidian v2 near-blacks as light-mode
  surfaces. Gone — do not reintroduce.
- Emoji as structural icons (lucide/SVG only; decorative emoji in copy OK).
- Gradient text on body copy; more than one animated gradient per view.
- Color-only status signals; removed focus rings; blocking spinners for long loads.

## The slop test

If a screen reads as "template AI gradient app" it failed: gradients must be the
branded reef ramp (not random purple-pink), glass must sit over the aurora with
real content density, and every flourish must attach to hierarchy (title, active
state, primary CTA) — never decoration for its own sake.
