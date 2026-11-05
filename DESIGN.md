# DESIGN.md — SAADAA Lister kit (v4, unslopped 5 Nov 2026)

The one design contract for the Lister. Supersedes v1 (warm ecru), v2 ("Obsidian
Flight-Deck") and v3 ("Golden Hour": aurora blobs, glass, Space Grotesk, violet/pink
tool colours) — none of those are in the app any more. Presentation only: a design
change never removes a feature, a panel or a click target.

## Character

Exact, calm, warm. An internal tool used all day: the chrome stays quiet and the
content (product photos, real numbers, the gift card) carries the colour.

## Tokens

All colours are tokens in `web/app/kit.css` (`:root` + `html.dark`), mirrored by the
legacy layer in `web/app/globals.css`. Never hard-code a hex in a component — use
`var(--k-…)`. A new colour goes in both themes at once.

- Ground: `--k-bg` flat paper. No dot grid, no orbs, no washes, no noise overlay.
- Surfaces: `--k-paper` cards, `--k-cream-2` page header, `--k-chip-bg` chips.
- Lines: `--k-line` hairlines; `--k-line-hover` on hover.
- Text: `--k-ink` primary, `--k-ink-3` secondary, `--k-mute` / `--k-mute-2` muted.
- Accent: SAADAA yellow `--k-y` (#F0C61E) — primary button, toggles, the one
  number that matters. Ink on yellow, never white.
- Kicker: brown `--k-brown` (#8C5A2B), uppercase, tracked — part of the brand.
- Meaning only: `--k-green` ok, `--k-rust` attention / error, `--k-tone-amber`
  partial. Decorative palette tones (blue, violet, teal…) are not used for chrome:
  StatStrip renders them neutral.

## Type

- Helvetica Neue for every UI string (`--k-font`, `--font-sans`, h1–h4).
- JetBrains Mono (`--k-mono`, `.font-mono`, `.k-id`) for SKUs, handles, figures.
- Weights 400 / 500 / 600. Nothing heavier (no `font-bold`, no 700–900).
- Page title 28px, panel title 15px, body 13–14px. Numbers `tabular-nums`.
- Sentence case, no exclamation marks, no greeting headlines, no trailing period
  on titles, labels or buttons.

## Layout

- Every route: `PageHero` (kicker · title · one-line text · actions, optional art
  of real photos/data) → `StatStrip` → tabs → panels. Editors, create and bulk
  screens keep their own structure (no hero).
- 4px grid for margins, paddings and gaps. Centring offsets (a rail on its dots)
  may be odd.
- Radii: controls 10, cards 14–16, panels 16–20, inner = outer − padding.

## Surfaces and effects

- Shadows: `--k-shadow` (small, neutral). No coloured shadows or glows.
- No hue gradients on surfaces, bars or text. Progress bars are solid
  `--k-brown` or `--k-y`. The gift card (`.gcf`) is the one rendered object
  allowed its foil gradient.
- Selection: hairline + `--k-halo` ring. "On" states use the control (toggle,
  check), not a filled card.
- Chips: one neutral chip style; the label says what it is.

## Motion

- One easing (`--k-ease`), short durations. Hover = colour/border change only;
  no lifts, no scale. Name the transitioned properties (no `transition-all`).
- Glyphs animate once on hover; they loop only on a real live state (`.is-live`).
- Allowed loops: spinners, skeleton shimmer, progress. Reduced motion = none.

## Before shipping a UI change

Read `Obsidian/3-Resources/Design-Patterns/UI Feedback Lessons.md` and the
project's `UI Feedback Loop.md`. Check 1440, 1920 and 390 widths, both themes.
