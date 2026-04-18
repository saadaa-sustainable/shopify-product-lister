# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## ⚠️ RULE #1 — SHOPIFY WRITES REQUIRE EXPLICIT USER CONFIRMATION (MOST IMPORTANT)

**NEVER implement, modify, or run any code that writes to Shopify without first asking the user.**

This covers ALL mutations against the Shopify Admin API, including but not limited to:
- Creating products (`POST /products.json`, `productCreate`)
- Updating products or variants (`productUpdate`, `variantUpdate`)
- Setting metafields (`metafieldsSet`)
- Publishing to sales channels (`publishablePublish`)
- Setting taxonomy categories (`productUpdate(category:)`)
- Deleting anything (`productDelete`, etc.)

Before touching any such code, stop and ask: **"This will write to Shopify — confirm before I proceed?"**

The live store (`saadaa-design.myshopify.com`) is production. Unintended writes cannot be automatically reversed.

## ⚠️ RULE #2 — ALWAYS PLAN FIRST, TODO TABLE IN EVERY RESPONSE

**Before answering any task**, even small ones:
1. Write a todo list with checkable items (`tasks/todo.md`)
2. State the plan briefly before doing any work
3. **End EVERY response** with the current todo list so the user can see it without scrolling up

The todo list must appear at the bottom of every single response as a **markdown table** with priority column:

```
---
📋 TODO

| Status | Task | Priority |
|--------|------|----------|
| ✅ | Done item | High |
| 🔲 | Pending item | Medium |
| 🔲 | Pending item | Low |
```

Use ✅ for done, 🔲 for pending. Never use plain checkboxes `[ ]` — always use the table format.
Never make the user scroll up to find the todo list. It must always be the last thing in the response.

## What this is

A single-store Shopify bulk product uploader. User fills an Excel template, drops it into a Streamlit UI, validation runs against the **live** Shopify store, then products + typed metafields + sales-channel publishing + AI-inferred category/tags are created via a multi-phase write. Every upload is also logged to a Google Sheet for audit. Target store is configured in `.env`; project is not multi-tenant.

## Commands

All Python commands assume the project's venv: `.venv\Scripts\python.exe` (Windows). Equivalent in bash: `./.venv/Scripts/python.exe`.

| Task | Command |
|---|---|
| Launch UI (primary workflow) | `run_ui.bat` or `.venv\Scripts\python.exe -m streamlit run app.py` |
| Regenerate Excel template | `.venv\Scripts\python.exe create_template.py` → writes `products_template.xlsx` |
| Refresh metafield definitions cache | `.venv\Scripts\python.exe fetch_metafields.py` → rewrites `metafield_definitions.json` |
| CLI dry-run (legacy) | `.venv\Scripts\python.exe main.py <file.xlsx> --dry-run` |
| CLI pre-flight (legacy) | `.venv\Scripts\python.exe main.py <file.xlsx> --validate-only` |
| Install deps | `.venv\Scripts\python.exe -m pip install -r requirements.txt` |

The **CLI `main.py` live-upload path is legacy** — it predates the multi-phase architecture and won't publish to channels, set categories, or enrich tags. Always use the UI for real uploads.

No test suite exists. No lint/format config. Python 3.14 via the bundled `.venv`.

## Architecture

### Multi-phase write is the core pattern

Every product upload runs four distinct Shopify API calls, in this order:

1. **Phase 1 — REST** `POST /admin/api/<v>/products.json` creates the product with title, variants, options, tags, description, body_html. `_suggested_category` is stripped from the payload before the call (it's an internal hint, not a REST field).
2. **Phase 2 — GraphQL** `metafieldsSet` mutation attaches typed metafields to the newly-created product GID.
3. **Phase 3 — GraphQL** `taxonomy.categories(search:)` + `productUpdate(category:)` sets the Shopify Standard Product Taxonomy category.
4. **Phase 4 — GraphQL** `publishablePublish` mutation published to every sales channel, one call per publication.

Each phase reports errors independently; a failure in phases 2–4 does not roll back the product. A row whose product creates but loses some metafields/channels/category is reported as `status="partial"`, not `"error"`. `uploader.upload_row()` orchestrates all four phases and returns an `UploadOutcome` dataclass. The UI (`app.py`) consumes this directly.

### Typed metafields require a per-type value builder

Shopify stores metafield values as strings, but serialization differs by type:

- `rich_text_field` → JSON matching Shopify's rich-text schema. `_rich_text_json` in `metafield_builder.py` also converts `<br>`/`</p>`/`</li>` + `\r\n` / `\r` / literal `\n` / `|` into paragraph breaks — matches how a human would paste multi-line text into Shopify admin.
- `list.product_reference` → JSON array of product GIDs (resolved from handles).
- `metaobject_reference` → single metaobject GID (resolved from handle via the metafield definition's metaobject_definition_id).
- Text types → raw string.

`metafield_builder.build_metafield_value(mf_def, raw_value, client)` reads the definition's `type.name` and returns a `BuildResult(value, type_name, warnings)`. Raises `MetafieldValueError` on unresolved handles; `UnsupportedMetafieldType` for types not yet implemented.

### Handle resolution is a three-step cached pipeline

User-facing references in Excel use **handles** (URL slugs), not GIDs:

- Product reference → `ShopifyClient.get_product_id_by_handle(handle)` (GraphQL `productByHandle`).
- Metaobject reference → (a) pull the metaobject definition's type from the metafield definition's validations, then (b) `metaobjectByHandle(type, handle)`. `ShopifyClient.get_metaobject_type_for_def(def_gid)` does (a).

All three lookups are in-memory cached per `ShopifyClient` instance, so repeat lookups during a batch do not hit the API.

### Metafield column convention

Every Excel column starting with `metafield_<namespace>.<key>` becomes a metafield. Column names are normalized to lowercase + underscores at Excel read time. `main._metafield_columns(row)` (validation) and `uploader._metafield_columns(row)` (upload) share this convention. Unknown namespaces default to `custom`.

### Excel template structure (3 sheets)

`create_template.py` emits a workbook with three sheets in this order, with the **Products** sheet set as active so Excel opens to it:

1. **Example** — header + italic notes row + one filled sample row. Reference only.
2. **Products** — header only. User adds products from row 2. **This is the sheet the uploader reads.**
3. **Instructions** — static guide.

`app.py:load_excel()` reads `sheet_name="Products"` and falls back to the first sheet for legacy templates.

### AI enrichment (rule-based + optional LLM)

`ai_enrichment.py` derives two things from the product title:

- **Category** (e.g. "T-shirts", "Hoodies & Sweatshirts", "Pants") — fed into the taxonomy-search + `productUpdate` call in Phase 3.
- **Tags** — always includes `"Product Lister Claude Listing"`. Adds `Men`/`Women`/`Unisex` via word-boundary regex (so "Women" doesn't accidentally match as "Men"). Adds `<Gender> Topwear` / `<Gender> Bottomwear` via rule-based keyword matching (t-shirt/polo/hoodie/camisole → Topwear; pants/skirt/palazzo/jeans/shorts → Bottomwear).

If `ANTHROPIC_API_KEY` is set, `_ai_enrich()` calls Claude Haiku 4.5 for richer classification; otherwise falls back to `_category_rule` / `_gender_tag` / `_wear_type_rule`. Results are `lru_cache`d per title. Decision was made to run rule-based only because the user's catalogue (standard apparel) is well-covered by the rules.

### Google Sheets audit log

`sheet_logger.py` appends every upload outcome as one row in a Google Sheet via `gspread` + a service account. Column order: seven output columns (timestamp, status, shopify_id, shopify_handle, shopify_url, metafields_summary, channels_published, errors) followed by the original input columns. Headers are written on first use. Non-blocking: sheet-log failures do not abort the upload.

### Streamlit UI state machine

`app.py` has these session-state keys that collectively define the current step:

- `df` — loaded products DataFrame (None until a file is uploaded)
- `filename` — uploaded filename
- `validation` — list of `{row, product, issues}` after pre-flight
- `upload_results` — list of `UploadOutcome` after live upload
- `confirm_upload` — transient flag set by the confirmation dialog
- `uploader_key` — integer bumped to force `st.file_uploader` to reset when the user clicks "Close file"
- `pending_balloons` — confetti trigger that survives the `st.rerun()` after upload
- `sheet_log_status` — tuple `(kind, msg)` for the "Google Sheet" chip in results

`current_step()` derives the visual stepper position. `_reset_all()` clears state and bumps `uploader_key`. The stepper is `position: fixed` (not sticky) because Streamlit's nested wrapper DOM breaks `position: sticky` regardless of `overflow` hacks.

### Safety gates

- **Pre-flight validation** (`validate_row` in `main.py`) must pass before upload is enabled in the UI. It resolves every referenced handle/metaobject and reports unresolved ones. No writes.
- **Confirmation modal** (`_confirm_upload_dialog` in `app.py`) shows product count + first 3 names and requires an explicit "Yes, upload" click.
- **Always-draft status** — regardless of any value in the Excel `status` column (removed from the template), `main.build_product_payload` hard-codes `status = "draft"`. User reviews and flips to `active` in Shopify admin.

## Files where key logic lives

- `shopify_client.py` — GraphQL client, caches, metafield definition loader, publication listing, `publishablePublish`, taxonomy search, `productUpdate(category:)`.
- `metafield_builder.py` — per-type value serialization (text, rich-text, product_reference, metaobject_reference, etc.).
- `uploader.py` — four-phase orchestration, error accounting, `UploadOutcome` dataclass.
- `ai_enrichment.py` — category + tag suggestions (rule-based with optional Claude Haiku fallback).
- `sheet_logger.py` — gspread wrapper; auto-headers; non-blocking append.
- `main.py` — validation logic (`validate_row`), Excel reading helpers, REST product payload builder (`build_product_payload`), weight/SKU/price parsers, CLI entry point (legacy). **CLI upload path is not feature-parity** with UI.
- `app.py` — Streamlit UI, all CSS/layout, custom confetti via `canvas-confetti` in the parent document.
- `create_template.py` — column schema (`COLUMNS` list), sample data (`SAMPLE_DATA`), Instructions sheet text.

## Configuration

- `.env` must define `SHOPIFY_STORE`, `SHOPIFY_ACCESS_TOKEN`, `SHOPIFY_API_VERSION` (defaults to `2024-10`). Optional: `GOOGLE_SHEETS_CREDENTIALS_PATH`, `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_WORKSHEET`, `ANTHROPIC_API_KEY`.
- `metafield_definitions.json` is a cached snapshot of the store's PRODUCT metafield definitions. **Delete to force a refresh** (or run `fetch_metafields.py`).
- `service_account.json` is the Google Sheets service account key. Share the target sheet with its `client_email` as Editor.
- `.env`, `service_account.json`, `upload_results.xlsx` are gitignored. `.env.example` documents required keys.

## Required Shopify Admin API scopes

The custom app's Admin API token must have:
`read_products`, `write_products`, `read_metaobjects`, `read_publications`, `write_publications`. Without the last two, Phase 4 (channel publishing) fails at the listing step with `"Could not list sales channels"`. Adding scopes requires a re-install of the app (generates a new token).

## Column conventions

- `base_price` is the current name; `price` is accepted for backward compat (`row.get("base_price") or row.get("price")`).
- `compare_at_price` is optional; when blank, the field is omitted from the variant payload.
- Variant fields (`sku`, `variant_weights`, `base_price`, `compare_at_price`) accept three formats: single value (`"29.99"`), positional list matching option_values count (`"A,B,C,D,E"`), or explicit map (`"S:A,M:B"`). Parsing lives in `parse_sku_map` / `parse_weight_map` / `parse_price_map`.
- **Weights are in grams.** `main._to_grams()` auto-converts kg-style decimals: values < 10 are multiplied by 1000 (so `0.140` and `140` both become 140 g). Variants are always sent with `weight_unit: "g"`.
- The `status` column was removed from the template — status is hard-coded to `draft` for all uploads.

## Windows-specific notes

- `main.py` reconfigures `sys.stdout`/`sys.stderr` to UTF-8 at import time. Unicode glyphs in terminal output (`✓`, `✗`, `→`, `•`) will otherwise crash the default cp1252 console.
- The UI's sidebar is forced-open via CSS (collapse button hidden). Intentional — users requested a permanent sidebar.
- Streamlit sticky positioning doesn't work reliably inside its nested wrapper DOM. The stepper is `position: fixed` instead of `sticky`, offset by `left: 316px` (sidebar width + gap). Main content has `padding-top: 88px` so it doesn't hide behind.
- Confetti uses `canvas-confetti` injected into the parent document via `window.parent` (iframe escape). Firing is gated by `st.session_state.pending_balloons` so the animation survives `st.rerun()`.




## Workflow Orchestration\
\
### 1. Plan Mode Default\
- Enter plan mode for ANY non-trivial task (3+ steps or architectural decisions)\
- If something goes sideways, STOP and re-plan immediately\
- Use plan mode for verification steps, not just building\
- Write detailed specs upfront to reduce ambiguity\
\
- always make a todo list
### 2. Subagent Strategy\
- Use subagents liberally to keep main context window clean\
- Offload research, exploration, and parallel analysis to subagents\
- For complex problems, throw more compute at it via subagents\
- One task per subagent for focused execution\
\
### 3. Self-Improvement Loop\
- After ANY correction from the user: update tasks/lessons.md with the pattern\
- Write rules for yourself that prevent the same mistake\
- Ruthlessly iterate on these lessons until mistake rate drops\
- Review lessons at session start for relevant project\
\
### 4. Verification Before Done\
- Never mark a task complete without proving it works\
- Diff behavior between main and your changes when relevant\
- Ask yourself: "Would a staff engineer approve this?"\
- Run tests, check logs, demonstrate correctness\
\
### 5. Demand Elegance (Balanced)\
- For non-trivial changes: pause and ask "is there a more elegant way?"\
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution"\
- Skip this for simple, obvious fixes -- don't over-engineer\
- Challenge your own work before presenting it\
\
### 6. Autonomous Bug Fixing\
- When given a bug report: just fix it. Don't ask for hand-holding\
- Point at logs, errors, failing tests -- then resolve them\
- Zero context switching required from the user\
- Go fix failing CI tests without being told how\
\
## Task Management\
\
1. Plan First: Write plan to tasks/todo.md with checkable items\
2. Verify Plan: Check in before starting implementation\
3. Track Progress: Mark items complete as you go\
4. Explain Changes: High-level summary at each step\
5. Document Results: Add review section to tasks/todo.md\
6. Capture Lessons: Update tasks/lessons.md after corrections\
\
## Core Principles\
\
- Simplicity First: Make every change as simple as possible. Impact minimal code.\
- No Laziness: Find root causes. No temporary fixes. Senior developer standards.\
- Minimal Impact: Only touch what's necessary. No side effects with new bugs.
