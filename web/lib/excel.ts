import type { ProductRow } from '@/context/wizard'

export async function parseExcel(file: File): Promise<ProductRow[]> {
  const { read, utils } = await import('xlsx')
  const buf = await file.arrayBuffer()
  const wb = read(buf, { type: 'array' })

  // Try 'Products' sheet first (our template), then fall back to first sheet
  const sheetName = wb.SheetNames.includes('Products') ? 'Products' : wb.SheetNames[0]
  const ws = wb.Sheets[sheetName]
  if (!ws) throw new Error('No sheet found in workbook')

  const rows: ProductRow[] = utils.sheet_to_json(ws, { defval: '' })

  // Normalize column names: lowercase + underscores
  const normalized = rows.map(row => {
    const out: ProductRow = {}
    for (const [k, v] of Object.entries(row)) {
      const key = k.trim().toLowerCase().replace(/\s+/g, '_')
      out[key] = v == null ? '' : String(v).trim()
    }
    return out
  })

  // Drop completely empty rows
  const nonEmpty = normalized.filter(row => Object.values(row).some(v => v !== ''))

  // Drop legacy notes row (italic hint row with "Required" in product_name)
  if (nonEmpty.length > 0) {
    const first = nonEmpty[0].product_name?.toLowerCase() ?? ''
    if (first.includes('required') && first.length < 60) {
      return nonEmpty.slice(1)
    }
  }

  return nonEmpty
}
