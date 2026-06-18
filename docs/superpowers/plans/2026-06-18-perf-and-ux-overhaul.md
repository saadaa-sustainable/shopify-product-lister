# Performance + UI/UX Overhaul — 2026-06-18

Driver: user wants (1) latency solved, (2) UI/UX simpler + premium + **mobile-first**, desktop & mobile.

## Decisions (locked with user)
- **Scope:** Deeper IA restructure (not just polish) — real home/launcher, grouped nav, split Duplicate's two modes into routes, consolidate the 7 tools.
- **Write-path:** YES parallelize live Shopify mutation loops — but throttle/retry gate FIRST, every write-path change dry-run on 1–2 products with explicit user OK per **RULE #1**.
- **Icons:** lucide-react (replaces emoji-as-icons; DESIGN.md bans emoji structural icons).
- **Type:** Inter everywhere (was referenced but never loaded).

## Root causes (from 8-agent diagnosis, 63 findings)
**Latency = backend, not bundle:**
1. Serial mutation loops — upload/duplicate/new-color-launch process rows one-at-a-time, each 4–10 sequential Shopify hops, no concurrency, no retry. + Anthropic /api/enrich per row on critical path.
2. Zero caching — every page re-hits Shopify live; /colors scans up to 2000 products serially; in-memory caches die per invocation.
3. Dead bundle weight — 33 files import full framer-motion (LazyMotion wired but never mounted); xlsx 430KB parses on main thread; full-res CDN thumbnails.

**Mobile was literally broken:** no viewport meta (Next 16) → phones at 980px; pb-safe undefined; Inter never loaded; emoji icons; 613 inline styles.

## Phases & status
- [x] **Phase 0 — Baseline:** build clean + 48/48 tests. (green floor)
- [x] **Phase 1a — Mobile foundation:** viewport export, Inter via next/font, 44px touch targets, safe-area utils, optimizePackageImports. Commit `613d424`. ✅ verified.
- [ ] **Phase 1b — Perf/render quick wins (no live writes):** cdnImg(url,w) on all thumbnails + width/height; cap result-grid stagger (>24 → fade once); lazy-load wizard steps 2–4; debounce searches.
- [ ] **Phase 2 — Caching reads:** shared getClient() singleton; unstable_cache / Cache-Control on colors/collections/duplicate-batches (short TTL + tag invalidation; never cache dup-conflict check).
- [ ] **Phase 3 — Bundle deep:** adopt LazyMotion for real (mount MotionProvider, migrate 33 `motion`→`m` imports), confirm chunk shrinks; move xlsx parse to worker/server.
- [ ] **Phase 4 — Write-path speedup (GATED, live store):** (a) throttle/retry backoff in ShopifyClient.graphql()/restPost() — behavior-neutral, land first; (b) parallelize upload-row phases (create first, then metafields/taxonomy/publish via Promise.all); (c) bounded-concurrency pool (3–5) across rows; (d) same for duplicate-products + new-color-launch; (e) fire-and-forget logChange/email via after()/waitUntil (must still run — MEMORY rules). Each (b)–(d) dry-run 1–2 products with user confirm.
- [ ] **Phase 5 — UX premium polish:** emoji→lucide SVG; Card primitive solid/optional-icon, reduce stacked glass blur on mobile; result-area skeletons; press-feedback (active:scale); standardize confirm modals via <Modal>; BulkEditor mobile card fallback; readable mobile type (≥12px); inline-style → primitives.
- [ ] **Phase 6 — IA restructure:** home/launcher above Step 1; grouped mobile-drawer nav with verb-led labels = page titles; shared <FilterBar> across search tools; split Duplicate's two modes into routes; plain-language copy (hide handles/metaobjects/namespaces behind disclosure).
- [ ] **Phase 7 (optional, isolated, high-risk):** single-verify JWT in proxy.ts behind flag, cross-role manual test.

## Guardrails (every phase)
- `npm run build` clean + 48/48 tests before commit.
- ZERO change to Shopify write payloads/sequence except Phase 4 (gated + dry-run + user OK).
- No auth behavior change except Phase 7.
- logChange() + PAUSE-tag on duplicates must keep firing (MEMORY rules).
- Caching must not mask freshly-written data (short TTL + invalidate on write).

## Risks
Live store saadaa-design: parallel mutations risk partial-product states / dup creates on retry / GraphQL cost bucket → throttle gate first, create-before-dependents, low concurrency, dry-run. Caching can hide new products. proxy.ts change is a security surface.
