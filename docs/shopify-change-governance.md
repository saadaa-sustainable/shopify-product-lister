
# December 6 Shopify governance — foundation PR (not release-ready)

**No deployment, production DB changes, Shopify writes, or live sheet changes authorized by this PR.** Feature branch deploys disabled in vercel.json.

Product Lister is the central register; OKR is task accountability; Master Change Log 2.0 is the chronological record. One explicit scoped approval, one shared ID, independent current-revision receipts. Existing October intake and changelog hooks remain. Approval and a valid OKR task plus durable registration are mandatory before a controlled write. A temporary sheet outage may delay reporting. No new strict gate is activated in this PR.

## Implemented foundation
- Version 1 shared contract: IST date/UUID ID, canonical payload binding, bounded reporting projection, signed service messages and independent receipts.
- SQL review drafts (not migrations): durable central register, child operation states and revision-keyed delivery queue; OKR task associations with monotonic revision and immutable linkage.
- Existing Lister change_events are the source for the proposed shadow capture trigger. Candidates are explicitly unverified observations, not proof of a Shopify change.
- Lister delivery engine reads before write, verifies afterwards, quarantines ambiguous writes. Existing legacy logs continue. OKR signed ingestion is explicitly disabled until staging configuration and migration.

## Proposed sheet extension (verify actual headers before migration)
A–U unchanged. V Change ID, W OKR Task ID, X OKR Task Link, Y Product Lister Link, Z Execution Status, AA Verification Status, AB Reporting Status, AC Approved By, AD Approval Time, AE Reverts Change ID, AF Revision, AG Report Hash. Use RAW values, a single serialized writer, full-column ID lookup and read-back. An unresolved append must not be blindly retried. No live sheet writes in this PR.

## Release blockers (do not merge)
- Generate proper migrations using local CLI after schema checks; apply only to isolated staging with explicit approval. SQL drafts are not run or validated against live schema.
- Implement trusted approval persistence/authorization and atomic registration/operation claims; connect every write path, including direct REST, GraphQL, theme and nightly operations. No raw approval object is proof.
- Implement durable CAS store and serialized Google Sheets transport, signed OKR client, outbox worker scheduling, revisions/history and independent Lister read-back; resolve quarantined leases manually until safe reconciliation exists.
- Connect OKR sheet intake: only bypass legacy task suggestions when the shared ID is independently linked, never drop unresolved rows silently. Add task history, founder dashboard, exception alerts and external read-only detection.
- Validate real sheet headers, task permissions, credential scope, concurrent workers, staging DB grants, real integration faults, type-check/build, and historical coverage. Then request release approval separately. No historical backfill in this PR.

Tests in this PR are pure contract/transport tests (synthetic data); not evidence of production enforcement. Existing deployment, task approval and Shopify authorization paths remain intact. 

## Canonical theme repository (proposed, not connected)

Keep a separate private theme repository, configured by repository name (never hard-coded to a historical backup). Seed it from a full read-only inventory of the current MAIN Shopify theme, preserving byte-level SHA-256 and checking every supported theme file. Do not import secrets or private customer data. Use reviewed main, staging/preview, protected production release, and short-lived feature/hotfix branches. Never connect a development branch to the published theme. A GitHub push to a connected theme can change Shopify; it requires explicit authorization. Native sync is not the only verification mechanism.

Theme evidence is optional for non-theme reports; a verified theme report requires a matching expected/observed manifest and identifies whether the target is preview or main. A matching preview must never count as a live release. Lister must resolve the configured canonical repository and approved immutable commit, independently read the currently published theme and compare complete inventories. Theme drift (missing, unexpected or modified files) is an exception, not an automatic overwrite. Only the existing approval gate can authorize deployment or rollback. Record GitHub commit SHA, actual theme ID, target, before/after manifest hashes and shared Change ID in task history and the changelog projection. Do not expose file contents in reporting. Theme-native editor commits or direct writes are unverified observations until reconciled against approved scope; do not fabricate approver attribution. Generated nightly assets need an explicit approved ownership/branch strategy before strict enforcement.

Official docs: https://shopify.dev/docs/storefronts/themes/tools/github ; https://shopify.dev/docs/storefronts/themes/best-practices/version-control
The theme evidence contract and drift functions in this increment are offline-tested building blocks. Actual GitHub/Shopify inventory reads, secret storage, branch protection, release automation, full report transport/display and live theme connection are not activated or implemented by this increment. The canonical repository has not been created. No deployment or production change is authorized.

## Shopify Rollouts / A/B experiments — draft integration

Shopify Markets > Rollouts remains the traffic and experiment engine. Do not use a GitHub branch as a substitute for a rollout. For theme replacements/code variants, link the control and treatment to separate immutable commits and distinct Shopify theme IDs where available. Editor-only changes may be stored as rollout overlays, not separate themes; do not assume all overlays appear in public API or Git. Record one OKR hypothesis and stable Shopify rollout ID, with a new approved shared Change ID for each intentional setup, edit, traffic split, pause/resume, end, winner application or rollback. Retain revision history and approved actor/scope. Observed changes without approval are exceptions, not retroactive approval.

Public Admin GraphQL Rollouts reads and webhooks were introduced October 1, 2026 (API 2026-10; read_rollouts scope). Scope/version availability for the installed app still needs verification. The read-only adapter in the Lister draft paginates root rollouts and treatment change identities separately; failures/incomplete pages are not an empty inventory. It does not register a webhook, call production or upgrade the actual store client. The shared report contract carries a rollout snapshot and explicitly mapped control/treatment IDs. Do not guess arm roles from ordering; public API can include zero-split extra treatments. Effective traffic allocation is distinct from configured allocation and actual measured sessions.

Protect the main theme: publishing a different theme through CLI or API can remove theme-editor rollout changes without a warning. Before any future approved publication, require a fresh complete rollout inventory and independently verified Shopify Admin inspection (including editor-only overlays); bind the review to the exact target commit/current main theme. Open theme rollouts, unknown change types, stale/unavailable inventory or missing review block the proposed release gate. Re-check immediately before publication. Do not automatically stop or modify existing experiments. Nightly shared theme assets and A/B copy stock sync must retain original control/treatment attribution and approval scope, record actual changes only, and not overwrite an intentional difference.

Results: use Shopify Analytics / ShopifyQL rollout_ids and rollout_treatment_id. Use WITH ROLLOUT_RESULTS for supported experiment rate comparisons and significance; ordinary sessions/sales queries use different counting rules. Rollout/treatment IDs are not sent automatically to GA4 pixels. Record primary metric, guardrails, run dates, actual exposures, overlap, confidence and decision; never auto-promote a winner. No results are inferred from allocation percentages.

Offline tests and draft report/read helpers only. Live discovery, admin review capture, webhook registration, automated reporting, experiment result retrieval and publication-gate wiring still require integration, isolated staging and explicit release approval. Existing A/B stock sync and theme fallback are unchanged.
Sources: https://shopify.dev/changelog/posts/read_rollouts ; https://help.shopify.com/en/manual/markets/rollouts/managing-rollouts ; https://help.shopify.com/en/manual/markets/rollouts/analytics

## Reporting transport increment (draft)
Shared receipts now bind report hashes. Signed OKR envelope and Sheet projection are implemented with mock tests. V–AS additive headers must be approved and provisioned before use. Actual Google adapter and single-writer durable lease are still required. No live writes or deployments.

## Persistent register review SQL (draft)
Phase 2 review DDL extends phase 1 with service-only approvals, immutable revisions, atomic registration, single-use operation claims and token-checked receipt settlement. Run phase 1 then phase 2 on disposable fixtures only. The Sheet writer is serialized globally and uncertain leases quarantine it. Automatic resolution of ambiguous mutations is forbidden. Expired unstarted operations and stale executing operations need explicit reconciliation before finalization; no new mutation is authorized by a retry. No migration, cron schedule or existing write route has been activated. Trusted approval issuance and isolated runtime validation are still required.

## Isolated staging worker (draft)
`GET /api/cron/shopify-change-sync` is disabled by default, explicitly refuses production deployments and requires a long cron bearer secret. No schedule was installed. It uses separate `GOVERNANCE_STAGING_DB_URL`, `GOVERNANCE_STAGING_DB_KEY`, `GOVERNANCE_STAGING_SHEET_ID`, `GOVERNANCE_STAGING_GOOGLE_CREDENTIALS`, `GOVERNANCE_STAGING_OKR_ORIGIN`, `GOVERNANCE_STAGING_LISTER_ORIGIN`, `GOVERNANCE_STAGING_OKR_TASK_LINK`, `GOVERNANCE_STAGING_LISTER_CHANGE_LINK`, and `SHOPIFY_GOVERNANCE_REPORT_SECRET` configuration; the link templates require `{taskId}` / `{changeId}` and verified staging routes. Do not populate these variables until a separate staging review approves the target IDs and credentials. Known live IDs/credentials are rejected, but an operator must still verify aliases and service-account permissions. The worker checks its durable lease before writes and quarantines unknown outcomes. No Shopify client is imported. Quarantine receipt recovery is read-only; operator settlement remains pending. SQL is review-only, with a disposable fixture CI job; live migrations and full application builds remain release blockers.

## Operation execution adapter (draft)
The operation wrapper and Supabase RPC adapter now register a plan-bound persisted approval, claim exactly one operation against the original OKR preflight, snapshot the exact approved payload and quarantine uncertain outcomes. Finalization is exposed as a service helper. No existing Shopify route uses this wrapper yet: trusted approval issuance, route-by-route adapters, independent Shopify read-back and staging acceptance remain required. No actual Shopify callback was executed; test callbacks are fixtures.
