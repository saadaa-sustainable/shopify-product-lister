import { guardedShopifyFetch, governedStaging } from '@/lib/shopify-change-boundary'
import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { logChange } from '@/lib/change-log'
import { logImageActivity } from '@/lib/activity-log'
import { getSessionUser } from '@/lib/auth'

export const runtime = 'nodejs'

export async function DELETE(req: NextRequest) {
  if (governedStaging()) return NextResponse.json({ error: 'Governed staging requires an approved operation adapter' }, { status: 409 })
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

  const base = `https://${store}/admin/api/${version}`

  // Fetch image URL and product title before deleting
  const [imgRes, prodRes] = await Promise.all([
    guardedShopifyFetch(`${base}/products/${productId}/images/${imageId}.json`, { headers: { 'X-Shopify-Access-Token': token } }),
    guardedShopifyFetch(`${base}/products/${productId}.json?fields=title,handle`,  { headers: { 'X-Shopify-Access-Token': token } }),
  ])
  const imgSrc: string  = imgRes.ok  ? ((await imgRes.json()).image?.src  ?? '') : ''
  const prod = prodRes.ok ? (await prodRes.json()).product : null
  const prodTitle: string  = prod?.title  ?? productId
  const prodHandle: string = prod?.handle ?? String(productId)

  // Delete the image
  const res = await guardedShopifyFetch(`${base}/products/${productId}/images/${imageId}.json`, {
    method: 'DELETE',
    headers: { 'X-Shopify-Access-Token': token },
  })

  if (!res.ok && res.status !== 404) {
    return NextResponse.json({ error: 'Delete failed' }, { status: res.status })
  }

  const caller = await getSessionUser()
  const name   = caller?.name ?? 'Unknown'
  const role   = caller?.role ?? ''

  logChange(name, role, 'Image Deleted', `Deleted from "${prodTitle}" — ${imgSrc || imageId}`)

  // Image activity timeline (fire-and-forget, never affects the response).
  const deletedName = imgSrc ? (imgSrc.split('/').pop() ?? '').split('?')[0] : String(imageId)
  void logImageActivity({
    user: caller?.name || caller?.email || 'Unknown',
    action: 'deleted',
    productHandle: prodHandle,
    productTitle: prodTitle,
    details: `Deleted 1 image (${deletedName})`,
    count: 1,
    imageUrl: imgSrc || undefined,
  })

  const imagePreview = imgSrc
    ? `<div style="margin-top:12px;text-align:center">
        <img src="${imgSrc}" alt="deleted image"
          style="max-width:200px;max-height:200px;border-radius:8px;border:1px solid #eee;object-fit:cover" />
        <p style="font-size:11px;color:#999;margin:6px 0 0">Deleted image</p>
       </div>`
    : ''

  await sendEmail(
    `Image deleted from "${prodTitle}"`,
    'Product Image Deleted',
    [
      { label: 'Product',    value: prodTitle },
      { label: 'Product ID', value: productId },
      { label: 'Deleted by', value: name },
      { label: 'Time',       value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
    ],
    imagePreview,
  )

  return NextResponse.json({ ok: true })
}
