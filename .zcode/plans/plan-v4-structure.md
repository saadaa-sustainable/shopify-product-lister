# Redesign v4 — "Reef Aurora: Structure" (IA + layout restructure)

Builds ON v3 Reef Aurora (visual system unchanged). This pass restructures
composition: shell, wizard layout, home, feature-page layouts. Same visual
tokens/primitives/motion as v3.

## Hard contracts (unchanged from v3)
1. Every Shopify mutation keeps explicit user confirmation.
2. `context/wizard.tsx` reducer/derived gating, all API routes,
   `lib/shopify-client.ts`, `lib/auth.ts` — byte-identical.
3. `ui/index.ts` barrel names stay; new components additive only.
4. a11y: focus rings, aria, 44px targets, reduced-motion, 16px mobile inputs.
5. Role gating behavior identical (nav visibility + layout redirects).

## User-preference guardrails (from git history)
- NO side-rail/bento layouts on Colors, Images (graphic), Admin — previously
  tried and reverted ("doesn't suit these views"). They stay full-width.
- Bento OK where it survived: Home, Duplicate, Tag Customers, Upload step 1.

## Phase S — Shell (AppShell + nav)
- **Collapsible sidebar**: desktop rail toggles 240px ↔ 76px icon rail
  (labels hide, icons center, group headers become separators). Pin state in
  `localStorage('sidebar')`, default expanded, no flash (read before paint is
  NOT needed — sidebar is client; brief default acceptable). Tooltips on icons
  when collapsed. Collapse button at sidebar foot.
- **Command palette (⌘K / Ctrl-K)**: new `components/CommandPalette.tsx`
  (no new deps — Radix Dialog + input + filtered list). Sources
  `navItemsForRole(role)` + "New Color Launch" extra. Arrow keys + Enter
  navigate; Esc closes. Trigger: keyboard + a search chip in header.
- **Header user menu**: avatar chip → ui/DropdownMenu (name, role, divider,
  Sign out via existing LogoutButton logic). Identity footer stays in
  expanded sidebar, hides in rail mode.
- AppShell public props unchanged → zero edits to route layouts.

## Phase W — Wizard dashboard layout
- `app/dashboard/page.tsx`: desktop becomes work-column (steps, progressive
  reveal EXACTLY as now) + right sticky **SessionRail** (new
  `components/steps/SessionRail.tsx`, client, `useWizard()`):
  file name/size, row count, validation ok/warn/error counts, upload
  progress/results summary, step checklist (mirrors `currentStep`), Reset
  (existing RESET action, with confirm Modal). Mobile: rail renders as
  compact summary strip above steps.
- Step components + Stepper + reducer untouched.

## Phase H — Home "mission control"
- Keep role-filtered launcher tiles but compact them (single-height quick
  actions grid; hero demoted).
- Add live widgets (client, graceful-empty):
  - **Recent duplicate batches** → `GET /api/shopify/duplicate-batches`
    (admin+uploader roles only; hide on 4xx/empty-config).
  - **Recently updated products** → `GET /api/shopify/products` (all roles;
    show 6-8 with thumbnail, link to relevant tool).
- New `components/home/RecentBatches.tsx`, `components/home/RecentProducts.tsx`.
- No new backend. No fake stats.

## Phase F — Feature pages
- **Duplicate**: duplicator tab → 3-zone workflow: sticky glass toolbar
  (filter) on top, product grid main, right rail = TransformForm + Batches
  (rail stacks below on <lg). Color-launch tab layout untouched except
  toolbar alignment. Page state/handlers identical.
- **Customer-tagger**: conditional swap → side-by-side master-detail on lg
  (list stays left w-2/5, detail right; below lg keep current swap
  behavior). Same state, both panels render when selectedCustomer on lg.
- **Collections**: keep mode machine; list mode gets sticky toolbar
  (search + New Collection + Bulk) and denser grid; detail mode arranges
  meta/fields + products as two columns on xl (visual composition only).
- **Colors / Graphic / Admin**: NO structural rails (guardrail). Unified
  sticky glass toolbar pattern (search/actions), denser spacing, full-width.

## Phase V — Verify & ship
- tsc, next build, jest green. Dev-server smoke: /login /home /dashboard.
- Branch `redesign/v4-structure` off v3 head. Push. Preview URL to user.
- NO master merge until user approves preview.
