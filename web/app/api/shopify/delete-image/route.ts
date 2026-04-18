import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { logChange } from '@/lib/change-log'
import { getSessionUser } from '@/lib/auth'

export const runtime = 'nodejs'

// ⚠️ Shopify write — deletes a product image permanently
export async function DELETE(req: NextRequest) {
  const store   = process.env.SHOPIFY_STORE
  const token   = process.env.SHOPIFY_ACCESS_TOKEN
  const version = process.env.SHOPIFY_API_VERSION ?? '2025-10'

  if (!store || !token) {
    return NextResponse.json({ error: 'Shopify not configured' }, { status: 500 })
  }

  const { productId, imageId } = await req.json()
  if (!productId || !imageId) {
    return NextResponse.json({ error: 'Missing productId or imageId' }, { status: 400 })
  }

  const res = await fetch(
    `https://${store}/admin/api/${version}/products/${productId}/images/${imageId}.json`,
    {
      method: 'DELETE',
      headers: { 'X-Shopify-Access-Token': token },
    }
  )

  if (!res.ok && res.status !== 404) {
    return NextResponse.json({ error: 'Delete failed' }, { status: res.status })
  }

  const caller = await getSessionUser()
  logChange(caller?.name ?? 'Unknown', caller?.role ?? '', 'Image Deleted', `Image ${imageId} removed from product ${productId}`)
  await sendEmail(
    `Image deleted from product ${productId}`,
    'Product Image Deleted',
    [
      { label: 'Product ID', value: productId },
      { label: 'Image ID',   value: imageId },
      { label: 'Deleted by', value: caller?.name ?? 'Unknown' },
      { label: 'Time',       value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
    ]
  )

  return NextResponse.json({ ok: true })
}
