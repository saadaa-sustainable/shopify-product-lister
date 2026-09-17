/** Size charts owned by the theme, not by Kiwi.
 *
 *  The storefront reads `assets/kiwi-charts.json` — a flat map of chart id -> { headers, rows } —
 *  and renders the table from it directly (see assets/pso-kiwi-main.js). A product is joined to its
 *  chart by the `custom.data_sizing_id_kiwi` metafield, whose value is the chart id.
 *
 *  Headers are stored UPPER CASE on purpose: the size-chip matcher in pso-kiwi-overlay.js uses
 *  case-sensitive /\bWAIST\b/-style regexes, so a title-cased header renders a table with no
 *  measurements on the chips.
 */

export const SEED_FILE = 'assets/kiwi-charts.json'
/** Shopify caps a theme asset at 256KB. */
export const SEED_SIZE_LIMIT = 262144
/** The metafield definition is multi_line_text_field — writing single_line_text_field is rejected. */
export const CHART_METAFIELD = { namespace: 'custom', key: 'data_sizing_id_kiwi', type: 'multi_line_text_field' } as const

export interface ChartTable {
  headers: string[]
  rows: Record<string, Record<string, string>>
  /** Everything below is ignored by the storefront and kept for the editor. It must survive a
   *  parse/serialise round trip — dropping it here silently wipes it on the next publish. */
  name?: string
  note?: string
  rules?: ChartRule[]
  match?: MatchMode
  /** ISO timestamp of the last save or publish. */
  updatedAt?: string
}

export type ChartMap = Record<string, ChartTable>

export function parseSeed(raw: string): ChartMap {
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Seed is not an object')
  const out: ChartMap = {}
  for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
    const c = v as Partial<ChartTable>
    if (!Array.isArray(c?.headers) || !c?.rows || typeof c.rows !== 'object') throw new Error(`Chart ${id} is malformed`)
    out[id] = {
      headers: c.headers.map(String),
      rows: c.rows as ChartTable['rows'],
      ...(c.name ? { name: String(c.name) } : {}),
      ...(c.note ? { note: String(c.note) } : {}),
      ...(Array.isArray(c.rules) ? { rules: c.rules } : {}),
      ...(c.match === 'all' || c.match === 'any' ? { match: c.match } : {}),
      ...(c.updatedAt ? { updatedAt: String(c.updatedAt) } : {}),
    }
  }
  return out
}

/** Matches how the file is already written on the theme, so diffs stay small. */
export function serialiseSeed(map: ChartMap): string {
  return JSON.stringify(map, null, 1)
}

export const normaliseHeader = (h: string) => h.trim().toUpperCase()
export const normaliseSize = (s: string) => s.trim().toUpperCase()

/** Drop cells for headers that no longer exist and add blanks for new ones, so the grid stays rectangular. */
export function reconcile(table: ChartTable, headers: string[], sizes: string[]): ChartTable {
  const hs = headers.map(normaliseHeader).filter(Boolean)
  const rows: ChartTable['rows'] = {}
  for (const raw of sizes) {
    const size = normaliseSize(raw)
    if (!size) continue
    const existing = table.rows[size] ?? {}
    rows[size] = Object.fromEntries(hs.map(h => [h, existing[h] ?? '']))
  }
  return { ...table, headers: hs, rows }
}

export function validateChart(id: string, table: ChartTable): string[] {
  const errs: string[] = []
  if (!/^[0-9]{3,12}$/.test(id)) errs.push('Chart id must be 3-12 digits — it is the value products carry in their metafield')
  if (!table.headers.length) errs.push('Add at least one measurement column')
  if (table.headers.some(h => h !== normaliseHeader(h))) errs.push('Measurement names must be upper case')
  if (new Set(table.headers).size !== table.headers.length) errs.push('Measurement names must be unique')
  const sizes = Object.keys(table.rows)
  if (!sizes.length) errs.push('Add at least one size row')
  if (sizes.some(s => s !== normaliseSize(s))) errs.push('Size names must be upper case')
  for (const [size, cells] of Object.entries(table.rows)) {
    for (const h of table.headers) {
      if (!(h in cells)) errs.push(`${size} is missing a value for ${h}`)
    }
  }
  return errs
}

/** 35" - 36"  ->  88.9 - 91.4   (the storefront does its own conversion; this is for the preview only) */
export function inchesToCm(value: string): string {
  const cm = (n: number) => (n * 2.54).toFixed(1)
  return value.replace(/(\d+(?:\.\d+)?)/g, m => cm(parseFloat(m))).replace(/"/g, '')
}

/** The other direction: a vendor chart arrives in cm and the storefront stores inches. */
export function cmToInches(value: string): string {
  if (!/\d/.test(value)) return value
  /* The cm suffix is optional but its whitespace must not be: "81 - 86" has to keep its dash spacing. */
  return value.replace(/(\d+(?:\.\d+)?)(?:\s*cm)?/gi, (m, n) => {
    const inches = parseFloat(n) / 2.54
    return `${inches.toFixed(1).replace(/\.0$/, '')}"`
  }).replace(/""/g, '"')
}

/** Every size the chart covers, ordered the way a shopper expects rather than alphabetically. */
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', 'XXL', '3XL', 'XXXL', '4XL', '5XL', '6XL']
export function orderSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a), ib = SIZE_ORDER.indexOf(b)
    if (ia === -1 && ib === -1) return a.localeCompare(b)
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })
}

/* ── Drafts and product rules ──────────────────────────────────────────────
 *  A chart lives in two places on purpose:
 *    drafts  — shop metafield `custom.size_chart_drafts`, invisible to shoppers
 *    live    — assets/kiwi-charts.json + each product's custom.size_chart_json
 *  "Save" only touches the first; "Publish" moves it to the second.
 */

export const DRAFTS_METAFIELD = { namespace: 'custom', key: 'size_chart_drafts', type: 'json' } as const

export type RuleKind = 'tag' | 'collection' | 'type' | 'vendor' | 'product' | 'all'
export type MatchMode = 'any' | 'all'

export interface ChartRule {
  kind: RuleKind
  value: string
}

export const RULE_LABELS: Record<RuleKind, string> = {
  tag: 'Product tag is',
  collection: 'In collection',
  type: 'Product type is',
  vendor: 'Product vendor is',
  product: 'Product is',
  all: 'All products',
}

export const RULE_PLACEHOLDERS: Record<RuleKind, string> = {
  tag: 'SDAS',
  collection: 'airy-linen-collection',
  type: 'Women Airy Linen Shorts',
  vendor: 'SAADAA',
  product: 'women-ecru-airy-linen-shorts',
  all: '—',
}

/** Shopify product-search syntax for one rule. Collections and products resolve separately. */
export function ruleTerm(r: ChartRule): string {
  const v = r.value.trim().replace(/"/g, '\\"')
  if (r.kind === 'all') return 'status:ACTIVE'
  if (!v) return ''
  if (r.kind === 'tag') return `tag:"${v}"`
  if (r.kind === 'type') return `product_type:"${v}"`
  if (r.kind === 'vendor') return `vendor:"${v}"`
  return ''
}

/** A chart is stored with the rules that assign it, so they can be re-run. */
export interface ChartMeta {
  name?: string
  note?: string
  rules?: ChartRule[]
  match?: MatchMode
  published?: boolean
}

/** Chart ids are an internal join key — nobody should have to invent one. */
export function newChartId(): string {
  return String(Date.now()).slice(-9)
}
