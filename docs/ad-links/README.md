# Ad links: Winter Wear `?item=`

Live since 31 Dec 2026, 2:35 PM IST, on the live theme `161744879862` and the cart A/B copy `170440687862`.

- **What it does:** on the Winter Wear page, `?item=<product name as a slug, or its handle>` puts that colour first in its row.
  Without `?item=` nothing changes. The Lister reads the live script, sees `URL_ITEM`, and then says "is the first card".
- **The change:** `winter-wear-item.patch`, 5 lines in `assets/diwali-special.js` (as pushed).
- **Backups and undo:** in the theme folder, `saadaa-push-backups/ww-ad-link-item-20261231/`. `node push.mjs restore` puts back
  each theme's own saved file.
- **Browser test:** `web/tools/ad-links/winter-wear-item-test.mjs` opens the live page with only that script swapped in the
  browser. Use it before changing the engine again. Repeated runs get HTTP 429 from Shopify's own suggestions script; the test
  does not count that error.
- **Before editing the engine:** fetch the file from each theme first. The theme folder's local copy can be older than live.

# Ad links: Category pages and Shop All

- **Two tabs, page first:** the team picks the page (11 category pages, 17 Shop All pages), then the product. The pages are listed in
  `PAGE_GROUPS` (`web/lib/ad-links.ts`). Old and deprecated Shop All collections are left out on purpose.
- **How the page puts the product first:** the shared ranking `snippets/saadaa-rank90.liquid` reads `?style=CODE&color=Colour`; the category
  page's script also moves that style's block to the top. The Lister reads both files and says "is the first card" only when they do it.
  This was lost once, in the 15 Dec 2026 ranking change: keep it when the ranking changes.
- **Category pages draw only the styles in their template** (`codes_women` / `codes_men`). A new style must be added there. Until then the
  Lister names it under "Not on this page".
- **Shop All hides** a colour with 40% or fewer of its sizes in stock, so the Lister does not offer it.
- **Theme tests:** in the theme folder, `tools/category-ad-links/` (`unit.cjs`, `test_links.mjs`).
