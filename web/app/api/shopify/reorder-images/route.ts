import { NextRequest, NextResponse } from 'next/server'
import { getActiveBrand } from '@/lib/brands/server'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const brand   = await getActiveBrand()
  const store   = process.env[brand.shopify.storeEnvKey] ?? ''
  const token   = process.env[brand.shopify.tokenEnvKey] ?? ''
  const version = brand.shopify.apiVersion ?? process.env.SHOPIFY_API_VERSION ?? '2024-10'

  if (!store || !token) {
    return NextResponse.json({ error: 'Shopify not configured' }, { status: 500 })
  }

  const { productId, imageId, position } = await req.json()
  if (!productId || !imageId || !position) {
    return NextResponse.json({ error: 'Missing productId, imageId, or position' }, { status: 400 })
  }

  const res = await fetch(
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

  return NextResponse.json({ ok: true })
}
