import type { SupabaseClient } from '@supabase/supabase-js'
import { listerDbEnabled, requireListerDb } from '@/lib/lister-db'
import { daysOnHand, leftOutReason, NO_CUT_CODES, styleUnits, type ColourRow } from '@/lib/stock-price-drop'

/** Clearance report store (table public.stock_price_drop_colours, migration 20261216120000) and its Excel file.
 *  One snapshot per IST day, 30 days kept. The table is not in the generated Database types yet, hence the untyped client. */
const TABLE = 'stock_price_drop_colours'
const KEEP_DAYS = 30
const istDate = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10)
const table = () => (requireListerDb() as unknown as SupabaseClient).from(TABLE)

type DbRow = {
  run_date: string; built_at: string; code: string; variant_code: string; product_id: string; title: string; handle: string; colours: number
  units: number; sizes: number; sizes_in_stock: number; in_stock_rate: number; sold_90d: number; median_units: number; median_sold_90d: number
  cover_days: number | null; high_stock: boolean; full_sizes: boolean; low_sales: boolean; all_match: boolean; top2: boolean; action: string; price: number
}

/** Replaces today's snapshot and trims old days. Never throws: the plan must not fail because the report table is down. */
export async function saveReport(rows: ColourRow[], builtAt: string): Promise<string> {
  if (!listerDbEnabled()) return 'report skipped: database off'
  try {
    const run_date = istDate(builtAt)
    const cutoff = istDate(new Date(new Date(builtAt).getTime() - KEEP_DAYS * 86_400_000).toISOString())
    const del = await table().delete().or(`run_date.eq.${run_date},run_date.lt.${cutoff}`)
    if (del.error) throw new Error(del.error.message)
    const data: DbRow[] = rows.map(r => ({
      run_date, built_at: builtAt, code: r.code, variant_code: r.variantCode, product_id: r.productId, title: r.title, handle: r.handle, colours: r.colours,
      units: r.units, sizes: r.sizes, sizes_in_stock: r.sizesInStock, in_stock_rate: r.inStockRate, sold_90d: r.sold90, median_units: r.medianUnits,
      median_sold_90d: r.medianSold90, cover_days: r.coverDays, high_stock: r.highStock, full_sizes: r.fullSizes, low_sales: r.lowSales,
      all_match: r.match, top2: r.top2, action: r.action, price: r.price,
    }))
    for (let i = 0; i < data.length; i += 500) {
      const ins = await table().insert(data.slice(i, i + 500))
      if (ins.error) throw new Error(ins.error.message)
    }
    return `report saved: ${data.length} colours`
  } catch (e) {
    console.error('[stock-price-drop] report', e instanceof Error ? e.message : e)
    return 'report failed'
  }
}

/** Latest snapshot, style code then top 2 / matching / most stock first. */
export async function latestReport(): Promise<{ builtAt: string; rows: ColourRow[] } | null> {
  const last = await table().select('run_date,built_at').order('run_date', { ascending: false }).limit(1).maybeSingle()
  if (last.error) throw new Error(last.error.message)
  if (!last.data) return null
  const out: DbRow[] = []
  for (let from = 0; ; from += 1000) {
    const page = await table().select('*').eq('run_date', (last.data as DbRow).run_date).order('id').range(from, from + 999)
    if (page.error) throw new Error(page.error.message)
    out.push(...(page.data as DbRow[]))
    if ((page.data ?? []).length < 1000) break
  }
  // style days of stock and the left-out reason follow from the saved columns, so the table needs no new ones
  const style = new Map<string, DbRow[]>()
  for (const r of out) style.set(r.code, [...(style.get(r.code) ?? []), r])
  const dohs = new Map([...style].map(([code, rs]) => [code, daysOnHand(
    styleUnits(rs.map(r => ({ colour: r.variant_code === r.code ? r.product_id : r.variant_code, units: r.units }))), rs.reduce((n, r) => n + r.sold_90d, 0))]))
  const doh = (code: string) => dohs.get(code) ?? null
  return {
    builtAt: (last.data as DbRow).built_at,
    rows: out.map(r => ({
      styleDoh: doh(r.code), leftOut: leftOutReason({ code: r.code, title: r.title, price: r.price, styleDoh: doh(r.code) }),
      code: r.code, variantCode: r.variant_code, productId: r.product_id, title: r.title, handle: r.handle, colours: r.colours, units: r.units, sizes: r.sizes,
      sizesInStock: r.sizes_in_stock, inStockRate: r.in_stock_rate, sold90: r.sold_90d, medianUnits: Number(r.median_units), medianSold90: Number(r.median_sold_90d),
      coverDays: r.cover_days, highStock: r.high_stock, fullSizes: r.full_sizes, lowSales: r.low_sales, match: r.all_match, top2: r.top2,
      action: r.action as ColourRow['action'], price: r.price,
    })),
  }
}

const ACTION: Record<string, string> = { cut: 'Price cut', restore: 'Back to full price', keep: 'Stays cut', 'hand-edited': 'Left as is', none: '' }
export const REPORT_COLUMNS = ['Product code', 'Colour-wise product code', 'Product', 'In-stock rate', 'Sizes in stock', 'Current inventory', 'Sold in last 90 days',
  'Style typical inventory', 'Style typical 90-day sales', 'Days of stock', 'High inventory', '100% in stock', 'Low sales', 'Qualifies', 'Top 2 to clear', 'Price action', 'Price', 'Style days of stock', 'Left out because', 'Product link'] as const

/** Plain cell values, one array per colour: shared by the Excel file and its test. */
export function reportValues(r: ColourRow): (string | number)[] {
  const yn = (b: boolean) => (b ? 'Yes' : 'No')
  return [r.code, r.variantCode, r.title, r.inStockRate / 100, `${r.sizesInStock}/${r.sizes}`, r.units, r.sold90, r.medianUnits, r.medianSold90,
    r.coverDays ?? 'No sales', yn(r.highStock), yn(r.fullSizes), yn(r.lowSales), yn(r.match), r.top2 ? 'TOP 2' : '', ACTION[r.action] ?? '', r.price,
    r.styleDoh ?? 'No sales', r.leftOut ?? '',
    `https://saadaa.in/products/${r.handle}`]
}

/** Colour-coded workbook: yellow = top 2 colours to clear in a style, cream = all 3 conditions match, green/red cells per condition. */
export async function reportWorkbook(rows: ColourRow[], builtAt: string): Promise<Buffer> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Stock clearance', { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] })
  ws.columns = REPORT_COLUMNS.map((header, i) => ({ header, width: [14, 24, 44, 13, 13, 16, 18, 20, 22, 13, 14, 13, 11, 12, 14, 18, 9, 13, 38, 48][i] }))
  const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } })
  ws.getRow(1).eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = fill('FF111111'); c.alignment = { vertical: 'middle', wrapText: true } })
  ws.getRow(1).height = 32
  for (const r of rows) {
    const row = ws.addRow(reportValues(r))
    row.getCell(4).numFmt = '0%'
    if (r.top2) row.eachCell({ includeEmpty: true }, c => { c.fill = fill('FFFFEE03'); c.font = { bold: true } })
    else if (r.match) row.eachCell({ includeEmpty: true }, c => { c.fill = fill('FFF7F0E8') })
    else [[11, r.highStock], [12, r.fullSizes], [13, r.lowSales]].forEach(([i, ok]) => { row.getCell(i as number).fill = fill(ok ? 'FFE4F4E8' : 'FFFBE4E4') })
    row.getCell(20).value = { text: `https://saadaa.in/products/${r.handle}`, hyperlink: `https://saadaa.in/products/${r.handle}` }
  }
  ws.autoFilter = { from: 'A1', to: { row: 1, column: REPORT_COLUMNS.length } }
  const info = wb.addWorksheet('How to read')
  info.getColumn(1).width = 120
  const built = new Date(builtAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
  ;[
    `Stock clearance report · built ${built} IST · ${rows.length} colours, ${new Set(rows.map(r => r.code)).size} product codes · ${rows.filter(r => r.match).length} qualify · ${rows.filter(r => r.top2).length} marked top 2`,
    '',
    'YELLOW row = top 2 colours to clear in that product code (the 2 matching colours with the most inventory).',
    'CREAM row = qualifies but is not in the top 2.',
    'Other rows: green cell = that condition is met, red cell = not met.',
    '',
    'The 3 conditions (a product code needs 3 or more live colours):',
    '1. High inventory: 20+ units and at least 1.5× the typical (median) colour of the same product code.',
    '2. 100% in-stock rate: every size of the colour has stock.',
    '3. Low sales: units sold in the last 90 complete days are at or below the typical (median) colour of the same product code.',
    '',
    'In-stock rate = sizes with stock ÷ all sizes. Days of stock = current inventory ÷ (90-day sales ÷ 90).',
    'Price action shows what the Stock price drop job does with the colour (price cut on the top 2; back to full price when a colour leaves the top 2).',
    'Price cut = ₹100 off. When that would land on ₹1,000–1,099 the price goes to ₹999 (₹1,199 → ₹999).',
    'Same stock on more than one product (Men, Women and Unisex; Nehru, Bandhgala and Modi jackets): counted as one colour. High inventory and Low sales are judged on that colour, with the sales of its products added up. Sold in last 90 days shows each product on its own.',
    'Left out even when all 3 conditions match: product codes with under 50 days of stock (style stock ÷ daily sales of the last 90 days), pure linen, products above ₹2,000, and style codes taken out by the team (' + NO_CUT_CODES.join(', ') + ').',
    'Skipped: products priced under ₹599, Pick Any, combos, sets, packs, bundles, A/B copies, pre-launch priced products and products not on the online store.',
  ].forEach((t, i) => { const c = info.getCell(i + 1, 1); c.value = t; if (i === 0) c.font = { bold: true } })
  info.getCell(3, 1).fill = fill('FFFFEE03'); info.getCell(4, 1).fill = fill('FFF7F0E8')
  return Buffer.from(await wb.xlsx.writeBuffer())
}
