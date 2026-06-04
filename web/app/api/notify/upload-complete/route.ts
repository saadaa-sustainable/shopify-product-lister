import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { sendEmail } from '@/lib/email'
import { logChange } from '@/lib/change-log'
import { getActiveBrand } from '@/lib/brands/server'

export const runtime = 'nodejs'

interface UploadSummary {
  total: number
  success: number
  partial: number
  error: number
  products: { title: string; handle: string; status: string; shopifyId?: string }[]
}

export async function POST(req: NextRequest) {
  const caller = await getSessionUser()
  if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const brand   = await getActiveBrand()
  const sheetId = process.env[brand.sheets.sheetIdEnvKey]
  const store   = process.env[brand.shopify.storeEnvKey] ?? ''

  const { total, success, partial, error, products } = await req.json() as UploadSummary

  const productRows = products.slice(0, 10).map(p =>
    `<tr style="border-bottom:1px solid #eee">
      <td style="padding:6px 8px;font-size:12px;color:#333">${p.title}</td>
      <td style="padding:6px 8px;font-size:12px;color:#666">${p.handle}</td>
      <td style="padding:6px 8px;font-size:12px;font-weight:600;color:${p.status === 'success' ? '#059669' : p.status === 'partial' ? '#d97706' : '#dc2626'}">${p.status}</td>
      ${p.shopifyId && store ? `<td style="padding:6px 8px"><a href="https://${store}/admin/products/${p.shopifyId}" style="font-size:11px;color:#6366f1">View ↗</a></td>` : '<td></td>'}
    </tr>`
  ).join('')

  const moreCount = products.length - 10
  const tableExtra = `
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eee;border-radius:8px;overflow:hidden;border-collapse:collapse">
      <thead>
        <tr style="background:#f5f5f5">
          <th style="padding:8px;text-align:left;font-size:11px;color:#666">Product</th>
          <th style="padding:8px;text-align:left;font-size:11px;color:#666">Handle</th>
          <th style="padding:8px;text-align:left;font-size:11px;color:#666">Status</th>
          <th style="padding:8px;font-size:11px;color:#666"></th>
        </tr>
      </thead>
      <tbody>${productRows}</tbody>
    </table>
    ${moreCount > 0 ? `<p style="font-size:11px;color:#999;margin:8px 0 0">+${moreCount} more products</p>` : ''}
  `

  logChange(caller.name, caller.role, 'Product Upload', `${success}/${total} products uploaded (${partial} partial, ${error} failed)`, sheetId)

  if (!brand.features.emailNotifications) {
    return NextResponse.json({ ok: true, emailSkipped: true })
  }

  await sendEmail(
    `Upload complete: ${success}/${total} products added`,
    `Product Upload Complete`,
    [
      { label: 'Uploaded by', value: caller.name },
      { label: 'Total',       value: String(total) },
      { label: 'Success',     value: `${success} products` },
      { label: 'Partial',     value: `${partial} products` },
      { label: 'Failed',      value: `${error} products` },
      { label: 'Time',        value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
    ],
    tableExtra
  )

  return NextResponse.json({ ok: true })
}
