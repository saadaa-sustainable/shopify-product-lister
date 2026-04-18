import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { logChange } from '@/lib/change-log'
import { getSessionUser } from '@/lib/auth'

export const runtime = 'nodejs'

// ⚠️ This writes to Shopify — confirmed by user (Rule #1)
export async function POST(req: NextRequest) {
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

  const res = await fetch(`https://${store}/admin/api/${version}/products/${productId}/images.json`, {
    method: 'POST',
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: { attachment, filename } }),
  })

  const json = await res.json()
  if (!res.ok) {
    return NextResponse.json({ error: json.errors ?? 'Upload failed' }, { status: res.status })
  }

  const caller = await getSessionUser()
  logChange(caller?.name ?? 'Unknown', caller?.role ?? '', 'Image Uploaded', `${filename} → product ${productId}`)
  await sendEmail(
    `Image uploaded: ${filename}`,
    'Product Image Uploaded',
    [
      { label: 'File',       value: filename },
      { label: 'Product ID', value: productId },
      { label: 'Uploaded by', value: caller?.name ?? 'Unknown' },
      { label: 'Time',       value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
    ]
  )

  return NextResponse.json({ src: json.image?.src, id: json.image?.id })
}
