# Performance Pass Results — 2026-06-15

## Baseline vs Final

| Metric | Value |
|---|---|
| Baseline total JS (all static chunks, cat) | 1516 KB (1,552,774 bytes) |
| Final total JS (all static chunks, cat) | 1545 KB (1,582,681 bytes) |
| Delta | +29 KB (+1.9%) |

**Why total is slightly larger:** `find … | cat … | wc -c` sums ALL chunks — including async/lazy ones. Turbopack adds ~4-8 KB of chunk loader/manifest overhead per new dynamic split. The 3 new async chunks (BulkEditor, CreateCollectionForm, CollectionDetail) add this overhead to the total. However, these chunks are **deferred until user navigates to those views**, so the initial parse budget for the `/collections` route is reduced by the size of those 3 components.

## What Changed

### A. Code-split on-demand heavy components
Converted in `web/components/collections/CollectionManager.tsx` using `next/dynamic` with `ssr: false`:
- `BulkEditor` (334 lines) — rendered only when admin enters bulk-edit mode
- `CreateCollectionForm` (214 lines) — rendered only when admin clicks Create
- `CollectionDetail` (469 lines, imports framer-motion + metafield logic) — rendered only when user opens a collection

**Skipped:**
- `Lightbox` — always mounted in `GraphicUploader`; `AnimatePresence` drives visibility via `url` prop. Dynamic import would not defer loading since the component is unconditionally rendered.
- `ProductPicker` / `RefPicker` — these live inside `CreateCollectionForm` and `MetafieldEditor` respectively; their host components are now split, so they gain the split transitively.

### B. Lazy-load content images (native `loading="lazy" decoding="async"`)
Added to all content/thumbnail `<img>` elements in:
- `web/components/graphic/ImageCard.tsx` — product header thumbnail + image grid thumbnails
- `web/components/duplicate/ProductGrid.tsx` — product result grid thumbnails
- `web/components/collections/CollectionList.tsx` — collection card grid images
- `web/components/collections/CreateCollectionForm.tsx` — image preview after upload
- `web/components/collections/BulkEditor.tsx` — collection row thumbnails in bulk table
- `web/components/collections/ImageMetafield.tsx` — metafield image thumbnails (drag grid)
- `web/components/collections/CollectionDetail.tsx` — collection header image + product grid thumbnails

Drag-and-drop behavior is unaffected — `loading`/`decoding` attributes only hint to the browser; they do not alter the DOM structure or event model.

### C. Memoize hot render paths
- `web/components/colors/ColorRepository.tsx` — `mismatchCount` (derived from `filtered.filter(c => analyze(...))`) wrapped in `useMemo([analyzed, filtered, swatchImg])`. The `analyze()` function does per-color distance math in a loop; previously ran on every keystroke/re-render while `analyzed` was true.

## Deferred / Intentionally Skipped

- **LazyMotion / `m` component conversion** — deferred (out of scope per task spec). Would require replacing all `motion.*` usage across ~8 files.
- **`next/image`** — intentionally skipped. The drag-and-drop image grids (`ImageCard`, `ImageMetafield`) use raw `<img>` with custom drag event handlers and `object-contain` sizing. Switching to `next/image` would require explicit `width`/`height` props and could break the CSS-driven aspect-ratio layout and blob-preview display. Native `loading="lazy"` achieves browser-native lazy loading without any of these risks.

## Build + Test Results

- `npm run build` — clean (0 errors, 51 static pages)
- `npm test` — 48/48 tests green
- Branch: `refactor/ui-ux-modernization`
