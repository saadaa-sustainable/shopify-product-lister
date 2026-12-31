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
