# Content Vault → Lister integration

The SAADAA Product Content Vault sends **approved E-Com PDP images** for one style × colour
(= one Shopify product) and the Lister places each image at its exact gallery position.

- Endpoint: `web/app/api/integrations/content-vault/sync/route.ts`
- Logic: `web/lib/content-vault/*` (contract, validate, resolve, place, store, service, media-target)
- Tests: `web/lib/__tests__/content-vault.test.ts`
- Only other change to existing code: `web/proxy.ts` lets `/api/integrations/content-vault/*` through
  when an `x-content-vault-key` header is present (the route itself checks the key).

## Final approval (default)

`CONTENT_VAULT_REVIEW=queue`: each transfer is matched to its product and parked as **Waiting** on
**Vault approvals** (`/content-vault`, roles admin + graphic, also in the sidebar). Incoming images
are shown slot by slot next to what is live. **Approve & place** runs the placement below;
**Reject** needs a note, which the Content Vault reads on its next status check and turns into
rework on those assets. A newer transfer of the same colourway replaces one still waiting.
Inline image bytes are kept in `web/.data/content-vault-media/` (named by SHA-256) until decided.
`CONTENT_VAULT_REVIEW=direct` restores place-on-arrival.

Files: `web/lib/content-vault/review.ts`, `media-files.ts`, `web/app/content-vault/page.tsx`,
`web/components/content-vault/ContentVaultReview.tsx`, `web/app/api/content-vault/inbox/route.ts`,
`web/app/api/content-vault/media/[file]/route.ts`. Also: nav item in `lib/nav-items.tsx`, role
guard in `proxy.ts`, launcher text in `app/home/page.tsx`.

## Two-stage approval (Vault review → Lister UI Canvas), 2026-12-02

**Roles:** Content Reviewer (approves / reworks in the Vault), Creator / Editor (uploads and fixes in the Vault),
Final Approver (UI Canvas in Lister). All rework and iterations happen in the Vault.

| Unified status | Where | Set by | Next |
|---|---|---|---|
| Draft | Vault | nothing uploaded / no slot media | upload |
| In Review (Vault) | Vault | assets waiting, or gate checks failing (ΔE, hash, missing slot) | approve / rework |
| Rework / Iteration (Vault) | Vault | Content Reviewer marks rework | fix, re-approve (new version vN+1) |
| Approved in Vault | Vault | every required slot approved and gate passes | auto-send (Live + Auto-send) or one click |
| In Lister (UI Canvas) | Lister | transfer received (`pending_review`, receipt `accepted`) | Final Approval or Final Rework |
| Final Rework (back in Vault) | both | Final Approver notes on exact slots / content / listing | Vault flags exactly those assets (`rework` + `finalRework` flag); re-approval = new iteration → re-sync |
| Final Approved (Lister) | both | Final Approver | images placed at exact slots, listing locked publish-ready; Vault shows it on the next status check |

**Guardrails:** unapproved / rework assets never leave the Vault (gate + proxy + Lister validation). Final Approval is blocked
while any slot flagged in the last Final Rework comes back with the same file **and** the same iteration. Each re-approval
after rework bumps the asset version, which is part of the transfer key, so the update replaces the waiting listing in place.

**Audit trail:** Lister keeps per listing every Vault approval (with version), arrival, Final Rework item and Final Approval
(time, actor, role, slot/field, note) and returns it in the receipt; the Vault shows it per listing and writes
LISTER_SHIFTED / LISTER_APPROVED / LISTER_REJECTED to the provenance ledger, plus per-asset review history and iterations.

**Verified live (SMDPT Midnight Blue):** approve 13 in Vault → arrives on UI Canvas → Final Rework on slot 03 + title →
only E02 flagged in Vault → re-approved as v2 → re-synced (no blocker) → Final Approval → Vault shows "Final Approved · locked".

## Safety

- **Off by default on Vercel** (production and previews): every Content Vault route answers 503
  "switched off" and reads/writes nothing until `CONTENT_VAULT_ENABLED=1` is set. Local `npm run dev` is always on.
- Hosted storage uses Vercel Blob with **private** access (connect a *private* Blob store): the review
  ledger and unpublished images never get a public URL; images are streamed to signed-in users by
  `/api/content-vault/media/<name>`.
- Default media target is **`fixture`**: a file-backed stand-in for Shopify galleries
  (`web/.data/content-vault-fixture.json`, seeded with demo products). **No Shopify calls.**
- `shopify-dev` needs separate `CONTENT_VAULT_SHOPIFY_STORE` / `CONTENT_VAULT_SHOPIFY_TOKEN` and refuses the live store.
- `shopify-live` is locked unless `CONTENT_VAULT_ALLOW_LIVE=1` (CLAUDE.md RULE #1: confirm first).
- The endpoint never creates products. No match → `422 product_not_found`, nothing written.

## Env (`web/.env.local`)

| Var | Value |
|---|---|
| `CONTENT_VAULT_ENABLED` | `1` to turn the feed on in a Vercel deployment (ignored locally) |
| `SAADAA_LISTER_API_KEY` | shared secret, same value in the Content Vault |
| `CONTENT_VAULT_MEDIA_TARGET` | `fixture` (default) · `shopify-dev` · `shopify-live` |
| `CONTENT_VAULT_ALLOW_LIVE` | leave unset |
| `CONTENT_VAULT_DATA_DIR` | optional, default `web/.data` |
| `CONTENT_VAULT_REVIEW` | `queue` (default) · `direct` |

## API

`POST /api/integrations/content-vault/sync` with `x-content-vault-key` and `{ items: [...] }` (max 10).
`GET …?health=1` · `GET …?idempotencyKey=scv-…` (reconcile) · `GET …?productId=…` (gallery read-back).

Status: `401` no key · `403` wrong key · `503` not configured · `422` validation (field errors) ·
per item in `results[]`: `200` listed/replayed · `409` in flight · `422` rejected · `502` placement failed (rolled back).

## Placement

1. Resolve the product: `shopifyProductId` → family tag (`externalSku`, alias applied) + colour name →
   colour hex (±12 RGB) → `${shopifyHandle}-${colour}` / `shopifyHandle`. Ties are rejected.
2. Per position 1..15: keep (not sent, pinned, or same image already there), move (same image elsewhere), or upload.
3. Reorder, read back and verify, then delete only the replaced non-pinned images.
   Replaced pinned cards (#02, #15) are kept after position 15.
4. Any failure before deletion removes this run's uploads and restores the old order.

Idempotency: same `idempotencyKey` → stored receipt, zero writes. A new key for the same colourway
re-uploads only slots whose `contentSha256` changed.

## Run locally

```bash
cd web && npm run dev     # http://localhost:3000
curl -H "x-content-vault-key: $SAADAA_LISTER_API_KEY" "http://localhost:3000/api/integrations/content-vault/sync?health=1"
```

Reset the stand-in: stop the server and delete `web/.data/`.
