import type { ShopifyClient } from '@/lib/shopify-client'
import { retryShopify5xx } from '@/lib/shopify-client'

/** Nightly: Shopify colour swatches → the "SHOPIFY SWATCHES" tab of the RFP SHEET COMPILED FOR MARKET PLACES.
 *  The sheet's Gemini "Product Specification Dashboard" cannot reach Shopify (its sandbox blocks outside
 *  requests), so this tab is its bridge: one row per ACTIVE colour product with the style code (matched to the
 *  codes in the JUMP LINKS tab, longest prefix wins), the Shopify colour name and swatch (custom.product_variant_name /
 *  custom.product_variant_value, rgb → hex), product link, image link and a small embedded thumbnail
 *  (data URI, ~3 KB) because the canvas cannot load images from the web.
 *  Pick Any / bundle parents and products without a colour name are left out.
 *  A run that finds less than half of the rows already in the tab stops and reports (a bad Shopify read must not
 *  empty the dashboard). The service account needs Editor access to the sheet. */
export const RFP_SHEET_ID = process.env.RFP_SHEET_ID || '140ikGWWcqvURxEmkbtQFIWAIbmuzAcHDOYwEubnVYfQ'
const TAB = 'SHOPIFY SWATCHES'
const HEADER = ['STYLE CODE', 'SKU CODE', 'COLOUR (SHOPIFY)', 'SWATCH HEX', 'PRODUCT TITLE', 'PRODUCT LINK', 'IMAGE URL', 'IMAGE THUMB (data URI)']

type Node = {
  handle: string; title: string
  featuredMedia: { preview: { image: { url: string } | null } | null } | null
  vn: { value: string } | null; vv: { value: string } | null
  variants: { nodes: { sku: string | null }[] }
}

export function rgbToHex(v: string | null | undefined): string {
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(v || '')
  if (m) return '#' + m.slice(1, 4).map(x => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase()
  return /^#[0-9a-f]{6}$/i.test(v || '') ? (v as string).toUpperCase() : ''
}

export function styleOf(sku: string, codes: string[]): string | null {
  return codes.filter(c => sku.startsWith(c)).sort((a, b) => b.length - a.length)[0] ?? null
}

async function thumb(url: string): Promise<string> {
  if (!url) return ''
  try {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'width=96', { signal: AbortSignal.timeout(15_000) })
    if (!r.ok) return ''
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length > 40_000) return ''   // a cell holds 50,000 characters
    return `data:${r.headers.get('content-type') || 'image/webp'};base64,${buf.toString('base64')}`
  } catch { return '' }
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length); let i = 0
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]) } }))
  return out
}

export async function syncRfpSwatches(client: ShopifyClient, creds: Record<string, unknown>, opts: { dry?: boolean } = {}) {
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
  const sheets = google.sheets({ version: 'v4', auth })

  const jl = await sheets.spreadsheets.values.get({ spreadsheetId: RFP_SHEET_ID, range: "'JUMP LINKS'!A2:A400" })
  const codes = [...new Set((jl.data.values ?? []).map(r => String(r[0] ?? '').trim()).filter(Boolean))]
  if (!codes.length) throw new Error('JUMP LINKS has no style codes')

  const found: { style: string; sku: string; colour: string; hex: string; title: string; handle: string; image: string }[] = []
  const seen = new Set<string>()
  let cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: Node[] } } = await retryShopify5xx(() => client.graphql(
      `query($c:String){products(first:100,after:$c,query:"status:active"){pageInfo{hasNextPage endCursor} nodes{handle title featuredMedia{preview{image{url}}}
        vn:metafield(namespace:"custom",key:"product_variant_name"){value} vv:metafield(namespace:"custom",key:"product_variant_value"){value} variants(first:1){nodes{sku}}}}}`,
      { c: cursor }))
    for (const n of d.products.nodes) {
      const sku = (n.variants.nodes[0]?.sku || '').split('_')[0]
      const colour = (n.vn?.value || '').trim()
      if (!sku || !colour || n.handle.includes('pick-any') || seen.has(sku)) continue
      const style = styleOf(sku, codes)
      if (!style) continue
      seen.add(sku)
      found.push({ style, sku, colour, hex: rgbToHex(n.vv?.value), title: n.title, handle: n.handle, image: n.featuredMedia?.preview?.image?.url || '' })
    }
    if (!d.products.pageInfo.hasNextPage) break
    cursor = d.products.pageInfo.endCursor
  }
  found.sort((a, b) => codes.indexOf(a.style) - codes.indexOf(b.style) || a.sku.localeCompare(b.sku))

  const meta = await sheets.spreadsheets.get({ spreadsheetId: RFP_SHEET_ID, fields: 'sheets.properties(sheetId,title)' })
  let gid = meta.data.sheets?.find(s => s.properties?.title === TAB)?.properties?.sheetId ?? null
  let before = 0
  if (gid != null) {
    const old = await sheets.spreadsheets.values.get({ spreadsheetId: RFP_SHEET_ID, range: `'${TAB}'!A2:A` })
    before = (old.data.values ?? []).length
  }
  const result = { styles: new Set(found.map(f => f.style)).size, rows: found.length, before, noHex: found.filter(f => !f.hex).length, written: false, stopped: '' }
  if (before && found.length < before / 2) { result.stopped = `${found.length} rows found vs ${before} in the tab; nothing written, check the Shopify read`; return result }
  if (opts.dry) return result

  const thumbs = await pool(found, 12, f => thumb(f.image))
  const rows = [HEADER, ...found.map((f, i) => [f.style, f.sku, f.colour, f.hex, f.title, `https://saadaa.in/products/${f.handle}`, f.image, thumbs[i]])]

  if (gid == null) {
    const add = await sheets.spreadsheets.batchUpdate({ spreadsheetId: RFP_SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { rowCount: rows.length + 50, columnCount: 9, frozenRowCount: 1 } } } }] } })
    gid = add.data.replies?.[0]?.addSheet?.properties?.sheetId ?? null
  }
  await sheets.spreadsheets.values.clear({ spreadsheetId: RFP_SHEET_ID, range: `'${TAB}'!A:I` })
  await sheets.spreadsheets.values.update({ spreadsheetId: RFP_SHEET_ID, range: `'${TAB}'!A1`, valueInputOption: 'RAW', requestBody: { values: rows } })
  // column I: the real photo inside the sheet (IMAGE() of the Shopify CDN link at 240 px) — owner 2 Dec 2026
  const photo = [['PHOTO'], ...found.map((_, i) => [`=IF(G${i + 2}="","",IMAGE(G${i + 2}&IF(ISNUMBER(SEARCH("?",G${i + 2})),"&","?")&"width=240",1))`])]
  await sheets.spreadsheets.values.update({ spreadsheetId: RFP_SHEET_ID, range: `'${TAB}'!I1`, valueInputOption: 'USER_ENTERED', requestBody: { values: photo } })

  // swatch cells filled with their own colour (white text on dark ones)
  if (gid != null) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: RFP_SHEET_ID, requestBody: { requests: [
      { updateDimensionProperties: { range: { sheetId: gid, dimension: 'ROWS', startIndex: 1, endIndex: rows.length }, properties: { pixelSize: 120 }, fields: 'pixelSize' } },
      { updateDimensionProperties: { range: { sheetId: gid, dimension: 'COLUMNS', startIndex: 8, endIndex: 9 }, properties: { pixelSize: 96 }, fields: 'pixelSize' } },
    ] } })
    const requests = found.flatMap((f, i) => {
      if (!f.hex) return []
      const [r, g, b] = [1, 3, 5].map(k => parseInt(f.hex.slice(k, k + 2), 16) / 255)
      const dark = 0.299 * r + 0.587 * g + 0.114 * b < 0.5
      return [{ repeatCell: { range: { sheetId: gid, startRowIndex: i + 1, endRowIndex: i + 2, startColumnIndex: 3, endColumnIndex: 4 },
        cell: { userEnteredFormat: { backgroundColor: { red: r, green: g, blue: b }, textFormat: { foregroundColor: dark ? { red: 1, green: 1, blue: 1 } : { red: 0, green: 0, blue: 0 } } } },
        fields: 'userEnteredFormat(backgroundColor,textFormat.foregroundColor)' } }]
    })
    for (let k = 0; k < requests.length; k += 300)
      await sheets.spreadsheets.batchUpdate({ spreadsheetId: RFP_SHEET_ID, requestBody: { requests: requests.slice(k, k + 300) } })
  }
  result.written = true
  return result
}
