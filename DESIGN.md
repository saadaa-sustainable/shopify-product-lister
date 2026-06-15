# DESIGN.md — Saadaa Lister Craft Contract

Authoritative design + craft rules for the UI/UX refactor. Synthesis of the
`impeccable`, `ui-ux-pro-max`, and `frontend-design` skills, reconciled with the
project's hard constraint: **keep the brand, refine it; zero functionality change.**

Every implementer and reviewer follows this file. When a skill rule conflicts with
brand identity, brand identity wins. When it conflicts with craft (and not identity),
craft wins.

## Register

**Product.** This is an internal data tool (bulk Shopify uploader). Design SERVES the
product: clarity, density, speed, and confidence first. Refined precision over
maximalism. Not a marketing surface — do not chase "bold/unforgettable"; chase
"effortless and trustworthy."

## Brand (do not change)

- Palette: warm ecru backgrounds, yellow accent `#F0C61E`. Full dark mode.
- All existing CSS variables in `web/app/globals.css` stay (incl. legacy mappings).
- Tone: calm, competent, warm-neutral. An operator's tool that respects their time.

## Color

- Keep the brand token palette. For any NEW color, author in OKLCH, reduce chroma near
  lightness extremes.
- Never pure `#000` / `#fff`. Tint neutrals toward the warm brand hue. (Optional, low
  risk: nudge `--bg-white` `#FFFFFF` → a faint warm `#FEFDFB`; only if it does not
  reduce contrast.)
- Contrast: body text ≥ 4.5:1, large/secondary ≥ 3:1, in BOTH themes. Verify dark mode
  independently.
- Functional color (error/success/warning) must also carry an icon or text, never color
  alone.

## Typography

- Body: keep the existing clean sans (Inter) — correct for dense product data.
- Hierarchy through scale + weight, not color. Step ratio ≥ 1.25. Headings 600–700,
  body 400, labels 500. Use the Phase 0 type scale tokens.
- Optional refinement (low risk): a distinctive display face for the logo / top-level
  page titles only, loaded via `next/font`. Keep body legible. Skip if it adds risk.
- Tabular figures for numeric columns, prices, counts, timers (`font-variant-numeric:
  tabular-nums`) to prevent layout shift.
- Body line length 65–75ch where long-form text exists.

## Layout

- Vary spacing for rhythm; do not pad everything identically. Use the 4/8px scale tokens.
- Vertical rhythm tiers: 16 / 24 / 32 / 48.
- **No nested cards.** Cards only when they are genuinely the best affordance (list rows,
  discrete records). Prefer spacing + dividers over wrapping everything in a container.
- One primary CTA per screen; secondary actions visually subordinate.
- Mobile-first; min-h-dvh not 100vh; no horizontal scroll; touch targets ≥ 44px with
  ≥ 8px spacing (already the project default — keep it).
- **Touch-target exception:** a compact `sm` control size (min-height 36px) is permitted
  ONLY for dense, desktop-context secondary actions (e.g. inline row actions, toolbar
  buttons). Primary actions, and any control that must work on mobile, use `md`+ (≥ 44px).

## Motion

- Durations: micro-interactions 150–250ms; larger transitions ≤ 400ms; never > 500ms.
- **Ease-out with exponential curves only. No bounce, no elastic, no overshoot.**
  Enter: ease-out. Exit: ease-in and ~60–70% of enter duration.
- Animate `transform` / `opacity` only. Never animate width/height/top/left/layout.
- One to two key animated elements per view. Stagger list/grid entrance 30–50ms/item.
- Press feedback: subtle scale 0.97–0.99, restore on release. No layout shift on press.
- Motion must express cause→effect (modal from its trigger, forward = up/left, back =
  down/right). Decorative-only motion is banned.
- Respect `prefers-reduced-motion` (global rule already neutralizes it — keep it).
- Animations must be interruptible and must never block input.

## Absolute Bans (match-and-refuse — rewrite if you're about to write these)

- **Gradient text** (`background-clip: text` + gradient). Replace existing
  `.text-gradient` / `.gradient-text` usages with a solid color; emphasize via
  weight/size. Leave the unused class defs alone but stop applying them.
- **Glassmorphism as decoration.** Glass (`backdrop-filter` blur) is allowed ONLY on the
  sticky header and true dismissible overlays (modal/sheet/toast backdrop). Everywhere
  else use solid `--bg-white` / `--bg-surface` surfaces. Do not add new decorative glass.
- **Side-stripe accent borders** (`border-left`/`border-right` > 1px as a colored accent).
  Use full borders, background tints, or leading icon/number instead.
- **Modal as first thought.** Prefer inline / progressive disclosure. Keep modals only
  where the existing flow already uses them (pickers, confirms) and they're the right call.
- **Identical endless card grids** and the **hero-metric template.**
- **Emoji as structural icons.** Use SVG icons; keep emoji only where it's decorative
  content the app already intentionally uses (e.g. success confetti / playful copy).

## Forms & Feedback

- Visible labels (not placeholder-only). Errors below the field. Helper text persistent.
- Validate on blur, not per keystroke. After a failed submit, focus the first invalid field.
- Loading → success/error state on every async action. Disable buttons while pending.
- Skeletons (not blocking spinners) for loads > ~300ms.
- Toasts: auto-dismiss 3–5s, `aria-live="polite"`, never steal focus. Offer undo for
  destructive/bulk actions (this is what the new Toast `action` is for).
- Confirm destructive actions; danger actions use the semantic danger color and are
  spatially separated from the primary CTA.

## Accessibility (CRITICAL — non-negotiable)

- Keep visible focus rings (`:focus-visible` already set). Never remove them.
- `aria-label` on icon-only buttons. Sequential heading hierarchy. Keyboard reachable.
- Modals: focus trap, ESC to close, scrim 40–60% to isolate foreground.
- Color is never the only signal.

## Performance

- WebP/AVIF + `next/image` with width/height (no CLS). Lazy-load below-fold + heavy media.
- Code-split heavy modals/pickers (`dynamic()`). Virtualize lists ≥ 50 items.
- Reuse shared motion variants (less JS). `LazyMotion` + `domAnimation` for framer.
- Debounce/throttle high-frequency handlers (search inputs, scroll).
- Net result must be ≤ baseline bundle; measure before/after.

## The slop test

If someone could look at a screen and say "AI made that" with no doubt, it failed.
No purple-on-white gradients, no decorative glass everywhere, no uniform card grids, no
gradient text. Refined, warm, brand-true, effortless.
