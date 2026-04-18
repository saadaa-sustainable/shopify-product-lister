# Shopify Product Lister

Bulk-upload products to **saadaa-design.myshopify.com** from an Excel file. Validates every reference against your live store before writing, creates products with typed metafields, publishes to all 13 sales channels, sets the Shopify Standard Taxonomy category, and logs each upload to a Google Sheet.

## Quick start

Double-click `run_ui.bat`. Browser opens at **http://localhost:8501**.

Workflow in the UI:

1. **Download template** (sidebar button) → open in Excel → fill the **Products** sheet starting at row 2 → save.
2. **Upload** the file in Step 1.
3. **Run pre-flight checks** (Step 2) — resolves every product handle and metaobject handle against your store. Fix any issues in Excel and re-validate.
4. **Upload to Shopify** (Step 3) — confirm in the modal. Products are created as **Draft**, published to all sales channels, with category and metafields set.
5. **Results** (Step 4) — table of outcomes, downloadable `upload_results.xlsx`, Google Sheet logged.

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

## First-time setup

If you're on a fresh machine, see `SETUP.md` (next section).

## Troubleshooting

**"Could not list sales channels"** → The Shopify app is missing `read_publications` / `write_publications` scopes. Shopify admin → Settings → Apps and sales channels → Develop apps → [your app] → Configure Admin API scopes → tick both → Save → Install app (generates a new token) → update `SHOPIFY_ACCESS_TOKEN` in `.env`.

**Metafield definitions out of date** → Delete `metafield_definitions.json` or run `python fetch_metafields.py`.

**UI shows stale class errors after I edited code** → Restart the Streamlit server (`@st.cache_resource` holds onto old class instances across hot-reloads). `run_ui.bat` restarts it fresh.

**Google Sheet not logging** → Confirm the sheet is shared with the service account email (from `service_account.json`'s `client_email` field) as Editor.

**Handle not found during pre-flight** → The referenced product hasn't been created in Shopify yet. Either create it manually first, or list it earlier in the same Excel so it exists before the referencing row runs.

## What's not in scope

The CLI (`python main.py file.xlsx`) exists but is **legacy** — predates the multi-phase architecture. It won't publish to channels, set categories, or do AI tag enrichment. Always use the UI for real uploads.

Product **updates** (modifying existing products) are not supported. Only **create** is implemented. If you need to tweak an uploaded product, do it in Shopify admin.

Image upload is not supported — add images manually in Shopify admin after creation.
