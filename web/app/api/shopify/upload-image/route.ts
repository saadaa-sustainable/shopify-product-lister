import { guardedShopifyFetch, governedStaging } from '@/lib/shopify-change-boundary'
import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { logChange } from '@/lib/change-log'
import { fetchProductMeta, logImageActivity } from '@/lib/activity-log'
import { getSessionUser } from '@/lib/auth'
import { warmUrls } from '@/lib/warm-photos'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  if (governedStaging()) return NextResponse.json({ error: 'Governed staging requires an approved operation adapter' }, { status: 409 })
  const store   = process.env.SHOPIFY_STORE
  const token   = process.env.SHOPIFY_ACCESS_TOKEN
  const version = process.env.SHOPIFY_API_VERSION ?? '2025-10'

  if (!store || !token) {
    return NextResponse.json({ error: 'Shopify not configured' }, { status: 500 })
  }

  const { productId, attachment, filename } = await req.json() as {
    productId: string
    attachment: string   // base64
    filename: string
  }

  // Upload image to Shopify
  const res = await guardedShopifyFetch(`https://${store}/admin/api/${version}/products/${productId}/images.json`, {
    method: 'POST',
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: { attachment, filename } }),
  })

  const json = await res.json()
  if (!res.ok) {
    return NextResponse.json({ error: json.errors ?? 'Upload failed' }, { status: res.status })
  }

  const imgSrc: string = json.image?.src ?? ''
  // build the CDN copies now so the first shopper on this photo does not wait (fire-and-forget)
  if (imgSrc) void warmUrls([imgSrc]).catch(() => {})

  // Fetch product title (non-blocking if it fails)
  let prodTitle: string = productId
  try {
    const pr = await guardedShopifyFetch(`https://${store}/admin/api/${version}/products/${productId}.json?fields=title`, {
      headers: { 'X-Shopify-Access-Token': token },
    })
    if (pr.ok) prodTitle = (await pr.json()).product?.title ?? productId
  } catch { /* */ }

  const caller = await getSessionUser()
  const name   = caller?.name ?? 'Unknown'
  const role   = caller?.role ?? ''

  logChange(name, role, 'Image Uploaded', `"${filename}" added to "${prodTitle}" — ${imgSrc}`)

  // Image activity timeline (fire-and-forget, never affects the response).
  void (async () => {
    try {
      const meta = await fetchProductMeta(productId)
      await logImageActivity({
        user: caller?.name || caller?.email || 'Unknown',
        action: 'added',
        productHandle: meta?.handle || String(productId),
        productTitle: meta?.title || prodTitle,
        details: `Added "${filename}"`,
        count: 1,
        imageUrl: imgSrc || undefined,
      })
    } catch { /* */ }
  })()

  const imagePreview = imgSrc
    ? `<div style="margin-top:12px;text-align:center">
        <img src="${imgSrc}" alt="${filename}"
          style="max-width:200px;max-height:200px;border-radius:8px;border:1px solid #eee;object-fit:cover" />
        <p style="font-size:11px;color:#999;margin:6px 0 0">${filename}</p>
       </div>`
    : ''

  await sendEmail(
    `Image uploaded to "${prodTitle}"`,
    'Product Image Uploaded',
    [
      { label: 'Product',     value: prodTitle },
      { label: 'File',        value: filename },
      { label: 'Uploaded by', value: name },
      { label: 'Time',        value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
    ],
    imagePreview,
  )

  return NextResponse.json({ src: imgSrc, id: json.image?.id })
}
