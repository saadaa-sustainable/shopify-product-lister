import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { fetchProductMeta, logImageActivity } from '@/lib/activity-log'

export const runtime = 'nodejs'

interface Body {
  productId: string   // numeric or GID
  sku: string
  productTitle?: string
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.productId || !body.sku) {
      return NextResponse.json({ error: 'productId and sku are required' }, { status: 400 })
    }
    const gid = String(body.productId).startsWith('gid://')
      ? body.productId
      : `gid://shopify/Product/${body.productId}`

    const client = clientFromEnv()
    const { renamed, userErrors } = await client.renameProductImagesBySku(gid, body.sku)
    if (userErrors.length) {
      return NextResponse.json({ error: userErrors.join('; ') }, { status: 400 })
    }

    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Product Images Renamed',
      `"${body.productTitle ?? body.productId}" — ${renamed} image(s) → ${body.sku}_1…${body.sku}_${renamed}`,
    )

    // Image activity timeline (fire-and-forget, never affects the response).
    void (async () => {
      try {
        const meta = await fetchProductMeta(gid)
        await logImageActivity({
          user: caller?.name || caller?.email || 'Unknown',
          action: 'renamed',
          productHandle: meta?.handle || String(body.productId),
          productTitle: meta?.title || body.productTitle,
          details: `Renamed ${renamed} image(s) → ${body.sku}_1…${body.sku}_${renamed}`,
          count: renamed,
        })
      } catch { /* */ }
    })()

    return NextResponse.json({ renamed })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Rename failed' }, { status: 500 })
  }
}
