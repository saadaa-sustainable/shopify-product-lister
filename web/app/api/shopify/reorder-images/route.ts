import { guardedShopifyFetch, governedStaging } from '@/lib/shopify-change-boundary'
import { NextRequest, NextResponse } from 'next/server'
import { fetchProductMeta, logImageActivity } from '@/lib/activity-log'
import { logChange } from '@/lib/change-log'
import { getSessionUser } from '@/lib/auth'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  if (governedStaging()) return NextResponse.json({ error: 'Governed staging requires an approved operation adapter' }, { status: 409 })
  const store   = process.env.SHOPIFY_STORE
  const token   = process.env.SHOPIFY_ACCESS_TOKEN
  const version = process.env.SHOPIFY_API_VERSION ?? '2025-10'

  if (!store || !token) {
    return NextResponse.json({ error: 'Shopify not configured' }, { status: 500 })
  }

  // srcHint / fromPos are optional log-enrichment hints from newer clients —
  // old clients that omit them keep working unchanged.
  const { productId, imageId, position, srcHint, fromPos } = await req.json()
  if (!productId || !imageId || !position) {
    return NextResponse.json({ error: 'Missing productId, imageId, or position' }, { status: 400 })
  }

  const res = await guardedShopifyFetch(
    `https://${store}/admin/api/${version}/products/${productId}/images/${imageId}.json`,
    {
      method: 'PUT',
      headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: { id: Number(imageId), position } }),
    }
  )

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    return NextResponse.json({ error: err.errors ?? 'Reorder failed' }, { status: res.status })
  }

  // Image activity timeline (fire-and-forget, never affects the response).
  const caller = await getSessionUser()
  void (async () => {
    try {
      const meta = await fetchProductMeta(productId)

      // Moved image's src: prefer the client hint, else a best-effort fetch.
      let imageUrl: string | undefined = typeof srcHint === 'string' && srcHint ? srcHint : undefined
      if (!imageUrl) {
        try {
          const imgRes = await guardedShopifyFetch(
            `https://${store}/admin/api/${version}/products/${productId}/images/${imageId}.json`,
            { headers: { 'X-Shopify-Access-Token': token } },
          )
          if (imgRes.ok) imageUrl = (await imgRes.json())?.image?.src || undefined
        } catch { /* */ }
      }

      const from = Number(fromPos)
      const hasFrom = Number.isFinite(from) && from > 0

      // Main change-log audit trail (labeled 'Change' by the classifier).
      logChange(
        caller?.name ?? 'Unknown',
        caller?.role ?? '',
        'Image Reordered',
        `"${meta?.title || productId}" — ${hasFrom ? `image #${from} → #${position}` : `image moved to position ${position}`}`,
      )

      await logImageActivity({
        user: caller?.name || caller?.email || 'Unknown',
        action: 'reordered',
        productHandle: meta?.handle || String(productId),
        productTitle: meta?.title,
        details: hasFrom
          ? `Moved image #${from} → #${position}`
          : `Moved 1 image to position ${position}`,
        count: 1,
        imageUrl,
        fromPos: hasFrom ? from : undefined,
        toPos: Number(position),
      })
    } catch { /* */ }
  })()

  return NextResponse.json({ ok: true })
}
