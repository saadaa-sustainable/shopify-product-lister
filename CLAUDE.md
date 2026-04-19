# CLAUDE.md

## ⚠️ RULE #1 — SHOPIFY WRITES REQUIRE EXPLICIT USER CONFIRMATION

**NEVER write to Shopify without asking first.** Covers ALL mutations: create/update/delete products, variants, metafields, publishing, categories. Ask: **"This will write to Shopify — confirm?"** Live store (`saadaa-design.myshopify.com`) is production.

## ⚠️ RULE #2 — TOKEN BUDGET

1. **Graph before files** — `semantic_search_nodes` / `get_minimal_context` before Grep/Read
2. **Model routing** — Haiku for specialists, Sonnet for orchestration, Opus for deep arch
3. **Subagents isolate context** — dispatch for research/exploration
4. **Compact at 60%** — invoke `strategic-compact` skill
5. **Response depth default: 50%**
6. **Skills on-demand only**

## ⚠️ RULE #3 — TODO TABLE IN EVERY RESPONSE

End EVERY response with:
```
---
📋 TODO
| Status | Task | Priority |
|--------|------|----------|
| ✅ | Done | High |
| 🔲 | Pending | Medium |
```
Use ✅/🔲. Always last in response.

Output Mode: CAVEMAN — ultra-concise, no filler, no intros, straight to findings.

## What this is

Shopify bulk product uploader. Excel template → Streamlit UI → validation → multi-phase write (products + metafields + channel publishing + AI tags). Logged to Google Sheet. Single-store, not multi-tenant.

## Commands

`.venv\Scripts\python.exe` (Windows) / `./.venv/Scripts/python.exe` (bash)

| Task | Command |
|---|---|
| Launch UI | `run_ui.bat` or `python -m streamlit run app.py` |
| Regen template | `python create_template.py` |
| Refresh metafields cache | `python fetch_metafields.py` |
| CLI dry-run (legacy) | `python main.py <file.xlsx> --dry-run` |
| Install deps | `pip install -r requirements.txt` |

CLI `main.py` live-upload is legacy — won't publish channels/categories/tags. Use UI.

## Architecture

See `docs/architecture.md` for multi-phase write, metafield types, handle resolution, UI state machine.

## Configuration

- `.env`: `SHOPIFY_STORE`, `SHOPIFY_ACCESS_TOKEN`, `SHOPIFY_API_VERSION` (default `2024-10`). Optional: `GOOGLE_SHEETS_CREDENTIALS_PATH`, `GOOGLE_SHEET_ID`, `ANTHROPIC_API_KEY`.
- `metafield_definitions.json`: cached PRODUCT metafield defs. Delete to force refresh.
- `service_account.json`: Google Sheets service account. Share sheet with `client_email` as Editor.

## Required API scopes

`read_products`, `write_products`, `read_metaobjects`, `read_publications`, `write_publications`. Missing last two → Phase 4 fails. Adding scopes requires app re-install.

## Column conventions

- `base_price` current name; `price` accepted for compat.
- `compare_at_price` optional; blank = omitted from payload.
- Variant fields accept: single value, positional list, or explicit map (`"S:A,M:B"`). Parsing: `parse_sku_map` / `parse_weight_map` / `parse_price_map`.
- **Weights in grams.** `_to_grams()`: values < 10 × 1000 (0.140 → 140g). Always sent as `weight_unit: "g"`.
- `status` column removed — hard-coded `draft`.

## Windows notes

- UTF-8 stdout/stderr reconfigured at import (prevents cp1252 crash on Unicode glyphs).
- Sidebar forced-open via CSS. Intentional.
- Stepper is `position: fixed`, `left: 316px`. Main content `padding-top: 88px`.
- Confetti via `canvas-confetti` in `window.parent` (iframe escape), gated by `pending_balloons`.

## MCP Tools: code-review-graph

**Use graph BEFORE Grep/Glob/Read.**

| Tool | Use when |
|------|----------|
| `detect_changes` | Code review — risk-scored |
| `get_review_context` | Source snippets — token-efficient |
| `get_impact_radius` | Blast radius of a change |
| `get_affected_flows` | Impacted execution paths |
| `query_graph` | Callers, callees, imports, tests |
| `semantic_search_nodes` | Find by name/keyword |
| `get_architecture_overview` | High-level structure |
