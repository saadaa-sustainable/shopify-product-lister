# CLAUDE.md

## ⚠️ RULE #1 — SHOPIFY WRITES REQUIRE EXPLICIT USER CONFIRMATION
**NEVER write to Shopify without asking first.** Covers ALL mutations. Ask: **"This will write to Shopify — confirm?"** Live store: `saadaa-design.myshopify.com`.

## ⚠️ RULE #2 — TOKEN BUDGET
1. **Graph before files** — `semantic_search_nodes` / `get_minimal_context` before Grep/Read
2. **Model routing** — Haiku for specialists, Sonnet for orchestration, Opus for deep arch
3. **Subagents isolate context** — dispatch for research/exploration
4. **Compact at 40%** — invoke `strategic-compact` skill
5. **Response depth default: 50%** · **Skills on-demand only**

## ⚠️ RULE #3 — TODO TABLE IN EVERY RESPONSE
End EVERY response with `📋 TODO` table using ✅/🔲. Always last.

Output Mode: CAVEMAN — ultra-concise, no filler, straight to findings.

## What this is
Next.js bulk Shopify product uploader. Excel → validate → multi-phase write (products + metafields + channel publishing + AI tags). Google Sheet logging. Single-store.

**Primary UI:** `cd web && npm run dev` → `localhost:3000`
**Regen template:** `python tools/create_template.py`
**Refresh metafields:** `python tools/fetch_metafields.py`

## Config
`.env`: `SHOPIFY_STORE`, `SHOPIFY_ACCESS_TOKEN`, `SHOPIFY_API_VERSION` (default `2024-10`). Optional: `GOOGLE_SHEETS_CREDENTIALS_PATH`, `GOOGLE_SHEET_ID`, `ANTHROPIC_API_KEY`.

## Required API scopes
`read_products`, `write_products`, `read_metaobjects`, `read_publications`, `write_publications`.

## Column conventions
- `base_price` / `compare_at_price` (optional). Variant fields: single, positional list, or `"S:A,M:B"` map.
- **Weights in grams.** Values < 10 auto-converted × 1000 (0.140 → 140g).
- SKUs auto-generated from tag prefix (SD/SM/SU + category code) + color abbr + size. No `sku` column.
- `status` hard-coded `draft`.

## MCP Tools: code-review-graph
**Use graph BEFORE Grep/Glob/Read.**
`semantic_search_nodes` · `get_minimal_context` · `get_impact_radius` · `get_affected_flows` · `query_graph` · `get_architecture_overview`

## Shopify change governance — owner rule, 6 December 2026 (implementation under review)

Every intentional Shopify modification requires explicit approval for its exact scope and a valid OKR task. Record it in the Product Lister central register, Master Change Log 2.0 and the relevant OKR task using one immutable Change ID. Minor, draft, preview, automated and rollback changes are included. Related edits may share a task. Reporting retries must not repeat Shopify mutations. Three independently verified current-revision receipts are required for reporting completion; existing task/founder approvals remain separate. A temporary sheet outage may delay reporting only after approval, valid task association and durable registration. Unknown external changes are exceptions, never retroactively approved.

Implementation remains inactive pending separate migration, staging, deployment and Shopify-write approval. Do not merge or deploy this draft.

## Shared AI handoff — owner rule, 7 Dec 2026

Read [AI-HANDOFF.md](./AI-HANDOFF.md) before starting or resuming work. Claude and ChatGPT must append decisions, verified work, test evidence, blockers and next actions at every meaningful handoff and mirror cross-system decisions across both repositories. Engineering sign-off does not grant authority to merge, deploy, modify live data or write Shopify.
