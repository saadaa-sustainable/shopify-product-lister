# Shopify Product Lister

Bulk-upload products to **saadaa-design.myshopify.com** from an Excel file. A private **Next.js** web app: validates every reference against your live store before writing, creates products with typed metafields, publishes to all sales channels, sets the Shopify Standard Taxonomy category, and logs each upload to a Google Sheet.

It also bundles tools for image management, product duplication, collections, a color repository, and customer tagging.

### Bundle workspace

Open **Bundles** to search Pick Any 2–6 offers, then select a card for its full-page editor or choose **New bundle**. Review changes before saving. Family bundles draw colours from active products with the matching style tag; legacy bundles keep each slot's original FlyBundles colour eligibility. Existing pack size and style cannot be changed here. Missing legacy slot choices or new colour assignments need a Shopify/FlyBundles review.

**Setup ready** counts bundles with a valid active bundle product and required configuration; it does not verify a shopper's checkout. Selecting the tile shows those ready bundles. If readiness cannot be confirmed because Shopify returned incomplete linked-product data or the legacy offer map could not be verified, the bundle is marked **unverified**; use **Review unverified** to inspect it. An initial list failure shows an error and **Retry**; a later refresh failure keeps the last loaded list visible.

Family bundle colours preview automatically when its editor opens. **Refresh colours** checks again. Search and colour previews show up to 100 products; an **At least** count means more matches may exist. Narrow product search to find others; new matching active colours can join a family bundle automatically.

**History** in bundle editor shows every Lister edit per configuration: editor, IST timestamp, changed fields, and before/after values. No records are silently deleted. If Shopify's history metafield fills, further edits stop before product changes until an admin sets up a verified archive. History starts with next Lister edit; past changes made directly in Shopify are not imported.

### Product-page swatch order

Open **Operations → Swatch order** for ranking rules, run history and each changed colour list's stock counts, previous order and verified order. The same audit events sync to the **Swatch Order Timeline** tab in the Website Checklist.

Vercel calls `/api/cron/swatch-order` daily at 12:00 AM IST (`30 18 * * *` UTC). The job needs `CRON_SECRET`, the Lister database, Shopify Admin and Storefront credentials, and edit access to the checklist from the existing Google Sheets service account. `SHOPIFY_STOREFRONT_TOKEN` must have Storefront product inventory access.

The job defaults to preview mode. Enable `SWATCH_ORDER_LIVE=1` in the production environment after approval to allow Shopify updates. Review **Partial** or **Failed** runs in Lister. The next run checks Shopify for any interrupted family before deciding if live updates can resume, and retries checklist delivery for outstanding rows.

## Quick start

```bash
cd web
npm install
npm run dev
```

Open **http://localhost:3000** and log in. First-time machine? See [`docs/SETUP.md`](docs/SETUP.md).

### Roles

Each person logs in with their own password and sees only what they need.

| Role | Sees | Can do |
|---|---|---|
| **Admin** | Dashboard + Image Manager + Admin panel | Upload products, manage images, manage team members & passwords |
| **Uploader** | Dashboard | Upload products via Excel |
| **Graphic** | Image Manager | Upload, reorder, delete product images |

### Upload workflow

1. **Download template** (sidebar) → open in Excel → fill the **Products** sheet from row 2 → save.
2. **Upload** the file (Step 1) — parsed in-browser instantly.
3. **Validate** (Step 2) — resolves every product handle and metaobject handle against your store. Fix issues in Excel and re-validate.
4. **Upload to Shopify** (Step 3) — confirm in the modal. Each product is created as **Draft**, gets metafields, category, and is published to all sales channels.
5. **Results** (Step 4) — per-product status, Shopify admin links, downloadable `upload_results.xlsx`, Google Sheet logged.

## Excel column reference

**Core columns**

| Column | Format |
|---|---|
| product_name | required |
| description | plain text (Alt+Enter for line breaks) or HTML |
| tags | comma-separated; `Men`/`Women`/`Unisex`, `<Gender> Topwear`/`Bottomwear`, and `Product Lister Claude Listing` are added automatically |
| product_type | optional — falls back to auto-detected category |
| vendor | brand/vendor |
| option_name | e.g. `Size` |
| option_values | comma-separated, e.g. `S,M,L,XL,2XL` |
| sku | single prefix (`TEE-001` → auto-suffixed) **or** positional list (`SDJVT_S,SDJVT_M,...`) **or** explicit map (`S:SDJVT_S,M:SDJVT_M`) |
| variant_weights | per-variant grams. `S:140,M:160,L:180` or positional `140,160,180`. `0.140` is also accepted (auto-converted from kg) |
| base_price | single `999` or per-variant `S:999,M:1099` |
| compare_at_price | optional "Compare at" / MSRP, same formats as base_price |
| meta_description | SEO description |

**Metafield columns** (8 pre-configured for this store, prefix `metafield_custom.*`)

| Column | Type |
|---|---|
| metafield_custom.size_chart_note | rich text — newlines become paragraphs. Use `\|` as an in-cell separator if your cell is one long line |
| metafield_custom.data_sizing_id_kiwi | multi-line text |
| metafield_custom.category_filter_name | text |
| metafield_custom.style_with_product | comma-separated product handles |
| metafield_custom.product_variant_name | text |
| metafield_custom.product_variants | comma-separated product handles |
| metafield_custom.product_variant_value | text (e.g. `rgb(167,188,169)`) |
| metafield_custom.product_specification | metaobject handle |

To add more metafields later: add a column named `metafield_<namespace>.<key>`. The tool auto-detects it, looks up its type from the store's definitions, and serializes correctly.

## Python tooling (`tools/`)

Maintenance scripts, run from the repo root:

```bash
python tools/create_template.py     # regenerate products_template.xlsx
python tools/fetch_metafields.py    # refresh metafield_definitions.json from the store
```

Deps: `pip install -r tools/requirements.txt`.

## Troubleshooting

**"Could not list sales channels"** → The Shopify app is missing `read_publications` / `write_publications` scopes. Shopify admin → Settings → Apps and sales channels → Develop apps → [your app] → Configure Admin API scopes → tick both → Save → Install app (generates a new token) → update `SHOPIFY_ACCESS_TOKEN` in `.env`.

**Metafield definitions out of date** → Delete `tools/metafield_definitions.json` or run `python tools/fetch_metafields.py`.

**Google Sheet not logging** → Confirm the sheet is shared with the service account email (from `service_account.json`'s `client_email` field) as Editor.

**Handle not found during pre-flight** → The referenced product hasn't been created in Shopify yet. Either create it manually first, or list it earlier in the same Excel so it exists before the referencing row runs.

## What's not in scope

Product **updates** (modifying existing products) are not part of the bulk Excel flow — only **create**. To tweak an uploaded product, edit it in Shopify admin or use the in-app Duplicate / Collections tools.

## More docs

- [`docs/SETUP.md`](docs/SETUP.md) — fresh-machine setup
- [`docs/PROJECT_DOCS.md`](docs/PROJECT_DOCS.md) — full project documentation
- [`docs/architecture.md`](docs/architecture.md) — architecture reference
- [`CLAUDE.md`](CLAUDE.md) — conventions & rules for AI agents
