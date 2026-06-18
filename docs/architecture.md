# Architecture Reference

> Read this file when working on upload logic, metafields, or the UI state machine.

## Multi-phase write

Every product upload runs four Shopify API calls in order:

1. **Phase 1 — REST** `POST /products.json` — creates product (strips `_suggested_category`)
2. **Phase 2 — GraphQL** `metafieldsSet` — attaches typed metafields to GID
3. **Phase 3 — GraphQL** `taxonomy.categories(search:)` + `productUpdate(category:)` — sets taxonomy
4. **Phase 4 — GraphQL** `publishablePublish` — publishes to every sales channel

Phase failures are independent. Partial success → `status="partial"`, not `"error"`.

## Typed metafields

`metafield_builder.build_metafield_value(mf_def, raw_value, client)` → `BuildResult(value, type_name, warnings)`

- `rich_text_field` → JSON rich-text schema; converts `<br>`, `\n`, `|` → paragraph breaks
- `list.product_reference` → JSON array of GIDs (resolved from handles)
- `metaobject_reference` → single metaobject GID
- Text types → raw string

Raises `MetafieldValueError` (unresolved handle) or `UnsupportedMetafieldType`.

## Handle resolution (cached)

- Product handle → `ShopifyClient.get_product_id_by_handle()` (GraphQL `productByHandle`)
- Metaobject → type from `get_metaobject_type_for_def(def_gid)` → `metaobjectByHandle(type, handle)`

All lookups in-memory cached per client instance.

## Metafield column convention

Excel columns `metafield_<namespace>.<key>` → metafield. Names normalized to lowercase+underscores. Unknown namespace → `custom`.

## Excel template (3 sheets)

1. **Example** — sample row, reference only
2. **Products** — user fills from row 2; this is what uploader reads (`sheet_name="Products"`, falls back to sheet 0)
3. **Instructions** — static guide

## AI enrichment

`ai_enrichment.py` derives category + tags from title. Rule-based by default; uses Claude Haiku if `ANTHROPIC_API_KEY` set. Results `lru_cache`d per title.

Tags always include `"Product Lister Claude Listing"`. Gender (`Men`/`Women`/`Unisex`) via word-boundary regex. Wear type (Topwear/Bottomwear) via keyword rules.

## Google Sheets audit log

`sheet_logger.py` — gspread + service account. Appends per-upload row. Non-blocking (failures don't abort upload). Columns: timestamp, status, shopify_id, shopify_handle, shopify_url, metafields_summary, channels_published, errors, then input columns.

## Streamlit UI state machine

Session state keys: `df`, `filename`, `validation`, `upload_results`, `confirm_upload`, `uploader_key`, `pending_balloons`, `sheet_log_status`.

Stepper is `position: fixed` (not sticky — Streamlit iframe breaks sticky). `_reset_all()` clears state and bumps `uploader_key`.

## Safety gates

- Pre-flight: `validate_row` resolves all handles before any write
- Confirmation modal: shows product count + first 3 names
- Always-draft: `build_product_payload` hard-codes `status = "draft"`

## Key files

| File | Owns |
|------|------|
| `shopify_client.py` | GraphQL client, caches, publication listing, taxonomy |
| `metafield_builder.py` | Per-type value serialization |
| `uploader.py` | Four-phase orchestration, `UploadOutcome` |
| `ai_enrichment.py` | Category + tag suggestions |
| `sheet_logger.py` | Sheets audit log |
| `main.py` | Validation, payload builder, parsers, CLI (legacy) |
| `app.py` | Streamlit UI, CSS, confetti |
| `tools/create_template.py` | Column schema, sample data |
