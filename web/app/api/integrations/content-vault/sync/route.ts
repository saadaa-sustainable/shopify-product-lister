import { NextRequest, NextResponse } from 'next/server'
import { withContext, storageMode } from '@/lib/content-vault/context'
import { CONTRACT_VERSION, IDEMPOTENCY_KEY_RE } from '@/lib/content-vault/contract'
import { reviewModeFromEnv, receiptFor } from '@/lib/content-vault/review'
import { checkApiKey, KEY_HEADER, receiveItem } from '@/lib/content-vault/service'
import { parseBatch } from '@/lib/content-vault/validate'

/**
 * Content Vault → Lister image placement.
 *
 *   POST /api/integrations/content-vault/sync      { items: ListingPayload[] } (or one item)
 *   GET  /api/integrations/content-vault/sync?idempotencyKey=scv-…   reconcile one transfer
 *   GET  /api/integrations/content-vault/sync?submissions=1          list recent submission decisions (for rework loopback)
 *   GET  /api/integrations/content-vault/sync?health=1               connection check
 *   GET  /api/integrations/content-vault/sync?productId=…             live gallery read-back (verification)
 *
 * Review: CONTENT_VAULT_REVIEW=queue (default) parks each transfer for final approval on the
 * /content-vault page (status `accepted` + review.pending_review); `direct` places immediately.
 *
 * Auth: `x-content-vault-key` = SAADAA_LISTER_API_KEY (proxy.ts lets this header through; this
 * route does the real check). Writes go to the media target in CONTENT_VAULT_MEDIA_TARGET
 * (fixture by default — no Shopify calls). Storage: web/.data locally, Vercel Blob when hosted.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

function auth(req: NextRequest) {
  return checkApiKey(req.headers.get(KEY_HEADER), process.env.SAADAA_LISTER_API_KEY)
}

const fail = (e: unknown, status = 503) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })

export async function GET(req: NextRequest) {
  const a = auth(req)
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status })
  const sp = req.nextUrl.searchParams

  try {
    if (sp.get('health')) {
      return await withContext(async ({ target }) =>
        NextResponse.json({ ok: true, contractVersion: CONTRACT_VERSION, target: target.kind, targetLabel: target.label, reviewMode: reviewModeFromEnv(), storage: storageMode() }),
      )
    }

    // Backend-only loopback feed: lets the Content Vault pull Final Rework / Final Approval
    // decisions (including exact vaultAssetId items) across devices without any user redirect.
    if (sp.get('submissions')) {
      return await withContext(async ({ store }) => {
        const submissions = store
          .listSubmissions()
          .slice(0, 100)
          .map(s => ({
            idempotencyKey: s.idempotencyKey,
            itemId: s.itemId,
            channel: s.payload.channel ?? 'ecom',
            status: s.status,
            submittedAt: s.submittedAt,
            decidedAt: s.decidedAt,
            decidedBy: s.decidedBy,
            decidedRole: s.decidedRole,
            note: s.note,
            reworkItems: s.reworkItems,
            locked: s.locked,
            assetIds: s.payload.media.map(m => m.vaultAssetId),
          }))
        return NextResponse.json({ ok: true, submissions })
      })
    }

    // Read-back for placement verification: the product's live gallery, in order.
    const productId = sp.get('productId')
    if (productId) {
      if (!/^(gid:\/\/shopify\/Product\/)?\d+$/.test(productId)) return NextResponse.json({ error: 'productId must be numeric or a Product GID' }, { status: 400 })
      return await withContext(async ({ target }) => {
        const product = await target.getProduct(productId)
        if (!product) return NextResponse.json({ error: 'not found' }, { status: 404 })
        const images = await target.listImages(product.id)
        const lifestyle = target.listLifestyle ? await target.listLifestyle(product.id) : []
        return NextResponse.json({ product: { id: product.id, handle: product.handle, title: product.title }, images, lifestyle, target: target.kind })
      })
    }

    const key = sp.get('idempotencyKey') ?? ''
    if (!IDEMPOTENCY_KEY_RE.test(key)) return NextResponse.json({ error: 'idempotencyKey must look like scv-<64 hex>' }, { status: 400 })
    return await withContext(async ({ target, store }) => {
      const receipt = receiptFor(store, target, key)
      if (receipt) return NextResponse.json(receipt)
      if (store.isInflight(key)) return NextResponse.json({ idempotencyKey: key, status: 'processing' }, { status: 202 })
      return NextResponse.json({ error: 'not found' }, { status: 404 })
    })
  } catch (e) {
    return fail(e)
  }
}

export async function POST(req: NextRequest) {
  const a = auth(req)
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'body must be JSON' }, { status: 400 })
  }
  const parsed = parseBatch(body)
  if (!parsed.ok) return NextResponse.json({ error: 'validation failed', errors: parsed.errors }, { status: 422 })

  // A single-item call may carry the key as a header too; it must agree with the body.
  const headerKey = req.headers.get('idempotency-key')
  if (headerKey && parsed.items.length === 1 && headerKey !== parsed.items[0].idempotencyKey)
    return NextResponse.json({ error: 'Idempotency-Key header does not match the body' }, { status: 422 })

  try {
    return await withContext(async ({ target, store, media }) => {
      const results = []
      const opts = { mode: reviewModeFromEnv(), media }
      for (const item of parsed.items) results.push(await receiveItem(target, store, item, opts)) // sequential: Shopify rate limits

      const isBatch = typeof body === 'object' && body !== null && Array.isArray((body as { items?: unknown }).items)
      if (!isBatch) {
        const r = results[0]
        return NextResponse.json({ ...r.receipt, replayed: r.replayed }, { status: r.httpStatus })
      }
      return NextResponse.json({
        contractVersion: CONTRACT_VERSION,
        target: target.kind,
        results: results.map(r => ({ httpStatus: r.httpStatus, replayed: r.replayed, ...r.receipt })),
      })
    })
  } catch (e) {
    return fail(e)
  }
}
