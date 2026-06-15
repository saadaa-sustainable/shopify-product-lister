# Design — Saadaa Lister: Design-System-Led UI/UX Refactor

**Date:** 2026-06-15
**Status:** Approved (design), pending implementation plan
**Owner:** Saadaa (website@saadaa.in)

## Summary

A complete UI/UX refactor of the Saadaa Shopify bulk product lister (Next.js
frontend in `web/`). The work modernizes the look-and-feel, adds purposeful
motion, and pays down component-level tech debt — **without changing any
functionality and without regressing performance** (performance should improve).

The stack is already modern (Next.js 16, React 19, Tailwind 4, Framer Motion 12),
so "modernize" here means polish, consistency, a shared design system, a unified
motion language, decomposition of oversized files, and a conservative repo cleanup
— not a framework upgrade.

## Goals

- Cohesive, modern UI with refined hierarchy, spacing, depth, and consistency.
- Purposeful, subtle motion (page transitions, staggered reveals, hover/press
  feedback, smooth loading states), honoring `prefers-reduced-motion`.
- A reusable UI primitive library so every page composes from the same parts.
- Decompose oversized files into focused, independently understandable units.
- Conservative repository cleanup (junk files only).

## Hard Constraints (non-negotiable)

- **Zero functionality change.** No edits to API routes, request/response shapes,
  Shopify write payloads, SKU generation, validation logic, or auth.
- **No performance regression.** Net performance should improve; measure before/after.
- **Keep the brand identity.** Warm ecru backgrounds + yellow accent (`#F0C61E`).
  Refine, do not replace.
- **Subtle motion only.** Premium and purposeful, never decorative or distracting.
- **Next.js 16 conventions.** This is not the Next.js in training data — read the
  relevant guide in `web/node_modules/next/dist/docs/` before writing any frontend
  code (per `web/AGENTS.md`).
- **Shopify writes still require explicit user confirmation** (project RULE #1).
  This refactor touches UI only and must not trigger or alter any write path.

## Approach

Incremental, foundation-first. Build the shared foundation (tokens + motion +
primitives), then migrate pages onto it one at a time, decomposing oversized files
during each page's migration. Each page is verified (`npm run build` typecheck +
`npm test` 41 tests + manual behavior parity) before moving to the next.

Rejected alternatives:
- **Full rewrite from scratch** — too risky for a live production store tool;
  high chance of silently breaking validation / Shopify-write / SKU behavior.
- **Polish-only, no restructure** — fast but leaves the oversized-file debt and
  inconsistent ad-hoc patterns in place; not a "complete" refactor.

## Architecture (layers)

### Layer 0 — Foundation (tokens + motion)

Extend `web/app/globals.css`. **Keep every existing token and the legacy variable
mappings** (e.g. `--bg`, `--accent`, `.glass-*`) so existing components keep
working unchanged. Add scales:

- Spacing scale, radius scale, typography scale (sizes + line-heights), z-index scale.
- Motion tokens: `--dur-fast` (150ms), `--dur-base` (250ms), `--dur-slow` (400ms),
  `--ease-out`, `--ease-spring`.

Expand `web/lib/motion.tsx` (currently 14 lines) into a single central variants
library — the one source of truth for motion:

- `fadeInUp`, `fadeIn`, `stagger` (container + item), `modal` (in/out),
  `pageTransition`, `listRow`, and `hover` / `press` interaction presets.
- Centralizing variants improves consistency and reduces per-component JS.

### Layer 1 — UI primitive library (`web/components/ui/`)

Standardize the parts every page composes from. Refactor existing primitives
(`Card`, `FileDropZone`, `FileInfoDisplay`, `HelpTips`, `Skeleton`, `VirtualTable`)
to match, and extract new ones from currently-inline markup:

- `Button` — variants (primary / secondary / ghost / danger), sizes, loading
  state, icon slot. Replaces scattered `.btn-*` usage.
- Form controls — `Input`, `Textarea`, `Select`, `Checkbox`, `Toggle` with
  consistent focus / disabled / error states.
- `Badge`, `Tag`, `StatusPill`.
- `Modal` / `Dialog` — `AnimatePresence` entrance/exit, focus trap, ESC-to-close,
  backdrop. Reused by `RefPicker`, `ProductPicker`, `BulkEditor`, and confirm dialogs.
- `Toast` provider + `useToast` hook — unifies the ad-hoc undo toasts currently
  living only in `GraphicUploader`.
- `Spinner`, `EmptyState`, `Tooltip`, `Tabs`.

These are markup/visual refactors. Where a component already exists, its props and
behavior are preserved; new primitives are extracted from existing inline markup
without changing what the page does.

### Layer 2 — Shell + transitions

- Polish `AppHeader`, `NavLinks`, `Stepper`, `ThemeToggle`, `AnimatedLayout` —
  unify motion using the Layer 0 variants.
- Add subtle route/page transitions via App Router `template.tsx`.
- Add per-route `loading.tsx` for instant skeleton states.
- Verify Next 16 conventions for `template.tsx` / `loading.tsx` before implementing.

### Layer 3 — Page migration (ordered low → high risk)

Each page: swap to UI primitives, apply motion presets, tighten spacing/hierarchy,
decompose oversized files (Layer 4), then verify before moving on.

1. `login` (162 lines)
2. `admin` (97) + admin components (`AdminCredentials`, `AdminUserManager`)
3. `colors` (`ColorRepository`, 299)
4. `collections` (9 components, ~2,031 lines)
5. `dashboard` wizard steps (`StepUpload`, `StepValidate`, `StepUploadShopify`, `StepResults`)
6. `customer-tagger` (611)
7. `graphic` (`GraphicUploader`, 1,066)
8. `duplicate` (`page.tsx`, 1,285)

### Layer 4 — Decompose oversized files (during their page's migration)

- `GraphicUploader` (1,066) → `ImageSearchBar`, `ImageGrid`, `ImageCard`,
  `BulkActionBar`, `RenameDialog`, `DeleteConfirm`, `UndoToast` (uses new Toast).
- `duplicate/page` (1,285) → `DuplicatorView` + `ColorLaunchView` + shared
  `ProductFilter` / `TransformForm`.
- `StepUploadShopify` (461), `RefPicker` (414), `BulkEditor` (332) → extract
  focused sub-components.
- `shopify-client` (802) → split by domain (products / collections / metafields /
  images) and re-export to preserve all existing imports. **Optional** — this is
  lib, not UI; only do it if it can be done with zero behavior risk. May be deferred.

Decomposition rule: preserve state ownership and data flow exactly; extract markup
and handlers into children, lift nothing that changes timing or side effects.

## Performance Plan

- Reuse shared Framer Motion variants (less JS per component).
- Adopt `LazyMotion` + `domAnimation` feature bundle to shrink the motion payload
  (verify compatibility with current usage first).
- `dynamic()` code-split heavy modals/pickers (`RefPicker`, `ProductPicker`,
  `BulkEditor`, lightbox).
- Keep `VirtualTable`; extend virtualization to any other long lists.
- Use `next/image` where raw `<img>` is used (verify Next 16 image conventions).
- Memoize expensive renders (color grid, validation tables).
- Record production build size and route bundle sizes before and after; report deltas.

## Repository Cleanup (conservative)

Delete (junk):
- `tmp_b64.txt` — git-tracked, decodes to corrupt binary (not an image, not a
  JSON/PEM secret). Safe to delete. Not a credential; no history scrub required.
- `code_review_graph.html` — git-tracked generated artifact.
- `CUserssaadaaAppDataLocalTempbuild_output.txt` (root) and
  `web/CUserssaadaaAppDataLocalTempbuild_output.txt` — stray Windows build dumps.
- `__pycache__/` — untracked Python cache.

Gitignore additions:
- `tsconfig.tsbuildinfo`, `*build_output*.txt`.

**Keep** (intentional, do not touch): per-tool AI configs `.cursorrules`,
`.windsurfrules`, `.opencode.json`, `.kiro/`, `GEMINI.md`, `AGENTS.md`,
`.code-review-graph/`. No directory restructuring.

## Testing & Verification

- After each page migration: `npm run build` (typecheck) and `npm test` (41 tests)
  must stay green.
- Behavior parity: no changes to API routes, payload builders, validation, SKU
  generation, or auth. Diff-review each page to confirm only the view layer changed.
- Optional visual regression check via the `ui-visual-validator` agent /
  screenshots on key pages.

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Next 16 breaking changes vs. training data | Read `web/node_modules/next/dist/docs/` before coding each Next-specific feature (`template.tsx`, `loading.tsx`, `next/image`). |
| Inline-style → class migration shifts pixels | Migrate per-page; verify visually + by diff before moving on. |
| Decomposing 1,000+ line files drifts behavior | Preserve state ownership and data flow; extract markup/handlers only. |
| Performance regression from added motion | `LazyMotion`, shared variants, code-split; measure bundles before/after. |
| Accidental change to a Shopify-write path | UI-layer-only edits; lib write logic untouched; RULE #1 confirmation still required for any write. |

## Out of Scope

- Framework / dependency upgrades (already current).
- New features or behavior changes.
- Backend / API route logic.
- Directory restructuring beyond junk-file deletion.
- The optional `shopify-client` split if it carries any behavior risk.
