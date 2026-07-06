# Design v1 Baseline — "saadaa warm ecru" (pre-redesign snapshot)

> Snapshot taken 2026-07-07 before the Design v2 ("Obsidian Flight-Deck") rebuild.
> Git anchors: tag **`design-v1-original`** = commit `218e554` on `main`.
> Redesign happens on branch **`redesign/v2-obsidian`**. `main` is untouched.
> Full revert instructions: [`REVERT.md`](./REVERT.md).

## Stack (unchanged by redesign)

- Next.js 16 App Router (`web/`), React 19, TypeScript 5
- Tailwind CSS v4 via `@tailwindcss/postcss` (used mostly for layout utilities; colors come from CSS variables)
- framer-motion 12 (`LazyMotion` + `domAnimation` in `web/lib/motion.tsx`)
- canvas-confetti, xlsx, googleapis, jose
- Theming: CSS custom properties on `:root` / `html.dark`, brand overrides via `[data-brand="saadaa"|"weave"]` set server-side in `web/app/layout.tsx`

## Design language (v1)

- **Palette**: warm ecru/paper backgrounds (`#FAF8F5`, `#F5F1EC`, `#F0EAD6`), charcoal text (`#161513`), **yellow primary accent `#F0C61E`** (saadaa), **pale sage `#DFDCAF`** (weave). Warm gray borders. Purple/pink/indigo secondary accents for detail panels.
- **Typography**: `'Inter', -apple-system, …` declared in `globals.css` but Inter was never actually loaded (no `@import`/next-font) — effectively system font. No display/mono differentiation.
- **Surfaces**: `.glass-card` (blur 12px, radius 16), `.card`, `.card-muted`, `.header` sticky glass header.
- **Buttons**: `.btn-primary` (yellow fill), `.btn-secondary`, `.btn-ghost`, legacy `.glass-button`.
- **Inputs**: `.input`, legacy `.glass-input` — 12px radius, yellow focus ring.
- **Tags/badges**: `.tag`, `.tag-success|warning|error|info`, `.badge`, `.badge-yellow`.
- **Motion**: minimal — `fade-in` / `slide-up` keyframes, `AnimatedMain` stagger (0.08), spring on Stepper dots, hamburger morph in `NavLinks`.
- **Icons**: raw emoji throughout (📄 🔍 🚀 📊 🌙 ☀️ 🚪 ✕ ✓).
- **Contrast system**: `--on-accent` (text on accent bg) and `--accent-text` (accent used as text), added Jun 2026.

## Full token sheet (v1)

The complete v1 variable set lives in the tagged copy of `web/app/globals.css`
(581 lines). Recover it any time with:

```bash
git show design-v1-original:web/app/globals.css
```

Key values for quick reference:

| Token | saadaa light | saadaa dark | weave light | weave dark |
|---|---|---|---|---|
| `--bg-base` | `#FAF8F5` | `#1A1816` | `#FFFFFF` | `#16160F` |
| `--bg-surface` | `#F5F1EC` | `#242220` | `#F7F6EC` | `#201F15` |
| `--text-primary` | `#161513` | `#FAF8F5` | `#1A1A14` | `#FAF9EE` |
| `--accent` | `#F0C61E` | `#F5D02E` | `#DFDCAF` | `#DFDCAF` |
| `--on-accent` | `#161513` | `#161513` | `#2A2A1A` | `#1A1A10` |
| `--border-primary` | `#E7E2D2` | `#3A3632` | `#E7E5C7` | `#3A3A2B` |

## UI file inventory at snapshot (line counts)

| File | Lines | Role |
|---|---|---|
| `web/app/globals.css` | 581 | Design system core |
| `web/app/layout.tsx` | 31 | Root layout, brand attr, dark-flash guard |
| `web/lib/motion.tsx` | 14 | LazyMotion provider |
| `web/components/AppHeader.tsx` | 87 | Sticky glass header, logo, RoleBadge |
| `web/components/NavLinks.tsx` | 149 | Desktop pills + mobile slide-in drawer |
| `web/components/Stepper.tsx` | 109 | 4-step wizard bar + mobile bottom pill |
| `web/components/AnimatedLayout.tsx` | 57 | Stagger container/sections |
| `web/components/ThemeToggle.tsx` | 53 | ☀️/🌙 toggle, localStorage `theme` |
| `web/components/BrandSwitcher.tsx` | 32 | `<select>`, POST `/api/brand`, reload |
| `web/components/LogoutButton.tsx` | 31 | 🚪 Sign out |
| `web/components/ui/Card.tsx` | 55 | Icon+title glass card |
| `web/components/ui/Skeleton.tsx` | 28 | pulse block |
| `web/components/ui/FileDropZone.tsx` | 77 | drag-drop Excel |
| `web/components/ui/FileInfoDisplay.tsx` | 40 | file chip |
| `web/components/ui/HelpTips.tsx` | 74 | tips accordion |
| `web/components/ui/VirtualTable.tsx` | 92 | windowed table |
| `web/components/steps/StepUpload.tsx` | 202 | wizard step 1 |
| `web/components/steps/StepValidate.tsx` | 359 | wizard step 2 |
| `web/components/steps/StepUploadShopify.tsx` | 461 | wizard step 3 (Shopify writes) |
| `web/components/steps/StepResults.tsx` | 278 | wizard step 4 (+confetti) |
| `web/components/admin/AdminCredentials.tsx` | 258 | store creds form |
| `web/components/admin/AdminUserManager.tsx` | 257 | user CRUD |
| `web/components/graphic/GraphicUploader.tsx` | 1018 | image upload/reorder/delete (Shopify writes) |
| `web/app/dashboard/*` | 61 | wizard shell |
| `web/app/duplicate/page.tsx` | 1285 | product duplicator (Shopify writes) |
| `web/app/customer-tagger/page.tsx` | 611 | customer tagging (Shopify writes) |
| `web/app/admin/page.tsx` | 106 | admin home |
| `web/app/login/page.tsx` | 163 | brand-neutral login |
| `web/app/graphic/page.tsx` + layouts | ~30 | shells |

## Known v1 weaknesses (motivation for v2)

1. Inter/system font only; no typographic hierarchy (no display face, no tabular numerals for data).
2. Emoji as icons — inconsistent weight, platform-dependent rendering.
3. No confirmation step before Shopify mutations; writes start immediately on click.
4. Progress feedback inconsistent: some flows show `x/y` text, no unified progress UI, no ETA, no cancel.
5. Flat surfaces, no texture/depth; generic shadows; single-hue cards.
6. Motion sparse and linear (`easeOut` 0.3s), no springs outside Stepper, no exit animations on most elements.
7. Inline `style={{}}` color plumbing everywhere (hard to keep consistent).
8. `z-index: 9999/9998` magic numbers in NavLinks.
9. No skeleton system beyond one pulse block; no empty-state design.
10. `min-h-screen` (not `dvh`) in layouts; mobile Safari viewport jump.
