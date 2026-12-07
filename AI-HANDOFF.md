# AI-HANDOFF.md — SAADAA Shopify governance

Updated: 7 December 2026 (IST). **Engineering review: draft. Owner production sign-off: NOT GRANTED.**

This is the shared continuation and sign-off record for Claude, ChatGPT and other coding agents. Read alongside CLAUDE.md and AGENTS.md; it is evidence, not execution authority.

## Owner decisions
- 6 Dec: Every intentional Shopify mutation, including minor edits, backend changes, drafts, previews, automation, rollbacks and experiments, must have one shared immutable Change ID in Lister, Master Change Log 2.0 and the relevant OKR task. Group related changes under the same task. Obtain explicit approval for exact Shopify operation and scope.
- Lister is central register; OKR is accountability and review; existing master Sheet is audit history. Valid OKR linkage and durable registration before controlled writes. A temporary Sheet outage may delay reporting; no silent losses. Require three independent current-revision receipts. Retry reporting, never Shopify mutations.
- Proposed separate private main-theme repository seeded from verified current published theme; staging first, immutable commit/file hashes, protected releases. Shopify Rollouts remains A/B engine. Map explicit arms, track lifecycle/traffic and block unsafe theme publication. No automatic winner promotion.
- Founder dashboard must be **inside Product Lister's existing Change log page**, not a separate OKR dashboard.
- Owner explicitly approved separate feature branches, tests and draft PRs in both repos. **No merge, deploy, live DB migration, live Sheet edit, Shopify write, theme connection or rollout change without separate explicit approval.**

## Authoritative review links
- [Lister PR #97](https://github.com/saadaa-sustainable/shopify-product-lister/pull/97) — base master.
- [OKR PR #9](https://github.com/saadaa-sustainable/okr-mgs-task-management/pull/9) — base main.
- Both use feature/shopify-governance-dec06; review branch auto-deployment disabled. Recheck actual head and CI on each handoff.
- Detailed architecture and blockers: docs/shopify-change-governance.md in each repo.

## Engineering checkpoint (before this handoff)
Lister commit 634720c: [43 offline tests and disposable PostgreSQL passed](https://github.com/saadaa-sustainable/shopify-product-lister/actions/runs/47699432991). OKR commit 5fefdec3: [32 offline tests and disposable PostgreSQL passed](https://github.com/saadaa-sustainable/okr-mgs-task-management/actions/runs/47700020913). Earlier OKR SQL syntax failure corrected and retested. Not full builds or live acceptance.

Implemented in draft: shared report/approval contract, revision hashes, theme/rollout evidence, review-only register/outbox SQL, Lister adapters/worker and one-time operation wrapper, signed OKR reporting endpoint and task revision schema. Existing live writers and legacy OKR intake unchanged. Staging endpoints disabled. Review SQL not a deployed migration.
Pending: founder dashboard in existing changelog (see Lister PR for latest state), trusted approval issuance and per-route Shopify integration, legacy OKR intake wiring and durable exceptions, full builds/security/staging, external/historical reconciliation, canonical theme repo and baseline, live Rollouts inventory and result synchronization. No production modifications.

## Handoff rules — apply every meaningful change
1. Read this file, CLAUDE.md and AGENTS.md, check linked PR heads and CI before work. Do not overwrite another agent's work.
2. Append date (IST), agent, decision, exact file/commit/PR references, tests actually run/results, blockers, and next action. Distinguish tested, implemented but untested, pending and unauthorized.
3. Mirror shared decisions and checkpoints in the other repository's AI-HANDOFF.md. If unable, flag the other copy as stale and link the authoritative PR. Preserve history; do not create parallel systems.
4. Never store tokens, credentials or raw customer data. Engineering sign-off does not replace explicit owner authorization. Check actual branch after failed operations; do not claim unverified completion.

## Sign-off log
- 2026-12-07 / ChatGPT: 75 offline tests and both disposable DB checks verified at checkpoint; full app builds, staging and release pending.
- 2026-12-07 / Owner direction recorded by ChatGPT: place founder dashboard in Lister Change log; maintain shared AI handoff/sign-off. No release authorization.

**Engineering sign-off:** partial, draft-only. **Owner release sign-off:** NOT GRANTED.

## 2026-12-07 — ChatGPT founder dashboard handoff

- Implemented inside existing Lister `/changelog?view=founder` (not OKR). Feature commit `40a4c4b`: `web/app/changelog/page.tsx`, `web/components/changelog/FounderDashboard.tsx`, `web/app/api/changelog/founder/route.ts`, `web/lib/shopify-change-founder.ts` and tests. Existing historical changelog retained. The API is isolated-staging-only, requires signed admin session plus configured founder allowlist, exposes latest 200 register records and verified current-revision receipts. Theme and experiment evidence is recorded snapshots, not live analytics. No synthetic metrics. Search, filters, refresh and theme commit links included.
- Verified [Lister workflow 47738387294](https://github.com/saadaa-sustainable/shopify-product-lister/actions/runs/47738387294): 48/48 offline tests and disposable PostgreSQL checks passed. OKR checkpoint remains 32/32 tests and disposable PostgreSQL passed at `5fefdec3`. Total 80 offline tests across both repos; no full build or browser acceptance claimed. Docs updated in Lister `4cd3e87`.
- Next: verify full type-check/build, browser/access-control/staging acceptance, validate links and role policy, trusted approval issuance and existing Shopify write-path integration, legacy OKR intake wiring, historical/external reconciliation, canonical theme repository setup and live Rollouts results. No live configuration or data changes. Both PRs remain draft. **Owner production sign-off NOT GRANTED.**

## 2026-12-07 — ChatGPT integration and release-safety checkpoint

- Product Lister code checkpoint `46878ba`, [PR #97](https://github.com/saadaa-sustainable/shopify-product-lister/pull/97). Staging-only exact-request mutation boundary is wired to the shared Shopify GraphQL/REST clients, theme REST client and known direct image paths. Rejects live/reused credentials, unapproved requests, unsupported headers and replay; staged media transfers and legacy direct/bulk writes remain blocked in governed staging. First narrow operation adapter `POST /api/shopify/vendor-check/governed` consumes a pre-existing persisted single-operation approval and verified OKR receipt, independently reads vendor before/after, avoids redundant writes, settles uncertain outcomes without retry and queues the final report revision. It does not mint approvals. All real transport calls were mocked; no Shopify mutation performed.
- Lister [CI 47740964385](https://github.com/saadaa-sustainable/shopify-product-lister/actions/runs/47740964385): **60/60 offline tests, disposable PostgreSQL fixture checks, full TypeScript check and Next.js build passed** using dummy credentials. Existing founder dashboard stays in Change log.
- OKR code checkpoint `fbfb963`, [PR #9](https://github.com/saadaa-sustainable/okr-mgs-task-management/pull/9). Existing legacy intake now has an opt-in governed-ID partition: exact persisted task/revision/hash links suppress duplicate suggestions, malformed/conflicting IDs persist as exceptions before advancing the watermark. New review-only exception table; no migration applied. The existing live-wired intake refuses governed staging; leave `SHOPIFY_GOVERNANCE_INTAKE_ENABLED` disabled pending approved production activation. Local pre-push hook now refuses live technical-Doc sync on review branches/mixed refs.
- OKR [CI 47741728931](https://github.com/saadaa-sustainable/okr-mgs-task-management/actions/runs/47741728931): **36/36 contract tests and disposable PostgreSQL passed**, after correcting malformed review SQL found by CI. Latest full build was still running at checkpoint; earlier full TypeScript/build succeeded at [47739488377](https://github.com/saadaa-sustainable/okr-mgs-task-management/actions/runs/47739488377). Recheck latest build evidence before sign-off.
- **Remaining release blockers:** trusted authenticated approval issuance and UI, route-by-route adapters/read-back (one vendor pilot is not full coverage), full browser/role/isolated end-to-end staging and concurrency tests, safe reconciliation of historical or reordered sheet rows and external Shopify changes, exact live theme inventory and canonical private theme repository creation/connection (available GitHub connection has no create-repository action; store connection requires separate approval), live Rollouts discovery/results. Do not turn on staging with inherited live credentials for other services. No deployment or live config/data change.
- Owner release approval **NOT GRANTED**. Both default branches remained unchanged and both PRs draft/unmerged; Vercel returned no deployments for code checkpoint heads. Review branch deployment disabled. Recheck actual PR heads/CI before continuing.

## 2026-12-07 — Existing Shopify token and readiness check (ChatGPT)

- Owner clarified that the existing Shopify Admin access token should be checked and reused, not replaced or made dependent on another app connection. The existing Product Lister code expects `SHOPIFY_STORE`, `SHOPIFY_ACCESS_TOKEN`, `SHOPIFY_API_VERSION`. Prior setup had Shopify access configured; current Vercel project/deployment lookup returned not found, so the actual stored token and granted scopes have NOT been verified. Do not interpret connector access failure as token expiry. Never retrieve, paste or print the credential.
- Lister [commit 2c25cba](https://github.com/saadaa-sustainable/shopify-product-lister/commit/2c25cbae811c5b42f04b2bcff129fbb578d5f7a3) adds `web/scripts/shopify-readiness.mjs` and five mock tests. Run `node scripts/shopify-readiness.mjs` inside the already configured `web/` runtime (with existing local env loaded). Three fixed read-only GraphQL queries verify shop/installation/scopes, main theme ID and Rollouts availability; sanitized outputs distinguish missing permissions from authentication failure. Optional read-only API-version override does not change the existing client. No actual Shopify call was performed. [CI 47742975605](https://github.com/saadaa-sustainable/shopify-product-lister/actions/runs/47742975605): 65/65 offline tests, disposable PostgreSQL and full TypeScript passed; latest application build was still running when inspected. Recheck before claiming final build success.
- Approval preparation helper `web/lib/shopify-change-approval.ts` added at `8908486`: signed founder confirmation challenge for the narrow staging vendor operation. It is NOT wired to an issuance RPC, API or UI yet; no behavioral acceptance tests for this new helper have been run. Do not treat it as completed approval issuance.
- Preserve separate isolated staging credentials for any future mutation tests. Use the existing live token only for approved read-only verification inside its trusted runtime, with least-privilege access. No deployment, theme connection, token rotation or Shopify write occurred. Owner production approval still NOT GRANTED.
