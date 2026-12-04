import { timingSafeEqual } from 'crypto'
import type { ListingPayload, PlacementReceipt, ReviewMode } from './contract'
import type { MediaTarget } from './media-target'
import type { MediaStore } from './media-files'
import { placeListing, PlacementError } from './place'
import { resolveProduct } from './resolve'
import { submitForReview } from './review'
import type { SyncStore } from './store'

/** Header the Content Vault server proxy sends. */
export const KEY_HEADER = 'x-content-vault-key'

export type AuthResult = { ok: true } | { ok: false; status: 401 | 403 | 503; error: string }

/** 503 when the Lister has no key configured, 401 missing, 403 wrong. Constant-time compare. */
export function checkApiKey(given: string | null, expected: string | undefined): AuthResult {
  if (!expected) return { ok: false, status: 503, error: 'SAADAA_LISTER_API_KEY is not configured on the Lister' }
  if (!given) return { ok: false, status: 401, error: `Missing ${KEY_HEADER}` }
  const a = Buffer.from(given), b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, status: 403, error: 'Invalid Content Vault key' }
  return { ok: true }
}

export interface ItemOutcome {
  /** 200 listed / replayed, 409 in flight, 422 rejected (fix and resend), 502 placement failed. */
  httpStatus: 200 | 409 | 422 | 502
  replayed: boolean
  receipt: PlacementReceipt
}

const base = (p: ListingPayload, target: MediaTarget) => ({
  idempotencyKey: p.idempotencyKey,
  itemId: p.source.itemId,
  target: target.kind,
  completedAt: new Date().toISOString(),
  placements: [],
})

/**
 * Receives one item. Queue mode (default) parks it for final approval in the Lister; direct mode
 * places it immediately. Replays return the stored receipt with zero writes.
 */
export async function receiveItem(
  target: MediaTarget,
  store: SyncStore,
  p: ListingPayload,
  opts: { mode: ReviewMode; media: MediaStore | null },
): Promise<ItemOutcome> {
  if (opts.mode === 'queue') return submitForReview(target, store, p, opts.media)
  if ((p.channel ?? 'ecom') === 'lifestyle')
    return { httpStatus: 422, replayed: false, receipt: { ...base(p, target), listingId: '', status: 'rejected', errors: [{ code: 'unsupported_channel', message: 'Lifestyle transfers need the review queue (CONTENT_VAULT_REVIEW=queue)' }] } }
  return syncItem(target, store, p)
}

/** Direct placement. Replays return the stored receipt with zero writes. */
export async function syncItem(target: MediaTarget, store: SyncStore, p: ListingPayload): Promise<ItemOutcome> {
  const prior = store.getReceipt(p.idempotencyKey)
  if (prior) return { httpStatus: 200, replayed: true, receipt: prior }
  if (store.isInflight(p.idempotencyKey))
    return { httpStatus: 409, replayed: false, receipt: { ...base(p, target), listingId: '', status: 'processing', errors: [{ code: 'in_flight', message: 'This transfer is already running; check again shortly' }] } }

  const res = await resolveProduct(target, p)
  if (!res.ok) return { httpStatus: 422, replayed: false, receipt: { ...base(p, target), listingId: '', status: 'rejected', errors: [res.error] } }

  const product = res.product
  if (!store.begin(p.idempotencyKey, product.id))
    return { httpStatus: 409, replayed: false, receipt: { ...base(p, target), listingId: '', status: 'processing', shopifyProductId: `gid://shopify/Product/${product.id}`, errors: [{ code: 'product_busy', message: 'Another transfer is updating this product; retry shortly' }] } }
  try {
    const { placements, removed } = await placeListing(target, store, p, product)
    const receipt: PlacementReceipt = {
      ...base(p, target),
      listingId: `cv_${product.id}`,
      status: 'listed',
      shopifyProductId: `gid://shopify/Product/${product.id}`,
      adminUrl: target.adminUrl(product.id),
      placements,
      removed,
      completedAt: new Date().toISOString(),
    }
    store.saveReceipt(receipt)
    return { httpStatus: 200, replayed: false, receipt }
  } catch (e) {
    const code = e instanceof PlacementError ? e.code : 'placement_failed'
    return {
      httpStatus: 502, replayed: false,
      receipt: { ...base(p, target), listingId: '', status: 'rejected', shopifyProductId: `gid://shopify/Product/${product.id}`, errors: [{ code, message: e instanceof Error ? e.message : String(e) }] },
    }
  } finally {
    store.end(p.idempotencyKey, product.id)
  }
}
