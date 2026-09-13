# SAADAA size-chart workspace

Updated 2026-09-13. Local implementation and QA handoff; not deployed.

## Interface

The `/size-charts` workspace adds chart and assignment summaries, combined search/status filters, accessible chart selection, and explicit Edit actions. The editor keeps measurements editable in inches alongside a separate shopper preview with inch/centimetre conversion. A keyboard-accessible switch controls preview visibility. Chart references sit under expandable details; condition fields and measurement cells have accessible names.

Save, publish, apply, duplicate, unpublish, and re-sync actions show a confirmation before calling their existing handlers. Delete retains its confirmation. API routes, request payloads, and Shopify write implementations are unchanged.

Shared controls use short spring transitions. The shared Toggle uses native button keyboard/disabled behavior. Toast celebration is explicitly opt-in for successful outcomes and uses one lazy-loaded confetti burst; reduced-motion preferences suppress it. The duplicate workflow reuses that celebration helper. No dependencies were added.

## Verification

- Jest: 226 tests passed across 22 suites.
- Next.js production build passed. Existing NFT tracing warning remains for `next.config.ts` through the sheets API route.
- An isolated local browser fixture imported the actual UI with synthetic data and mocked requests. Confirmed combined search plus Drafts filtering; 29 inches converts to 73.7 cm in preview without changing editor values; cancelling Save sends no save POST; confirming sends exactly one mocked save; Space operates the preview switch.
- No horizontal overflow at 320px or 360px. Desktop dark mode checked.

The fixture used CSS fallback fonts and its own header. Authenticated deployed behavior and the full application shell were not tested. No Shopify writes, deployment, or dependency installation occurred during this work.
