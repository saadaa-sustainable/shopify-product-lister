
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
