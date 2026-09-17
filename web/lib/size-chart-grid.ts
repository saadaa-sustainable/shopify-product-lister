/** Pure operations on a size-chart grid.
 *
 *  A grid is three things: an ordered list of sizes (rows), an ordered list of measurements
 *  (columns), and a cell map keyed `cells[size][measurement]`. Because the map is keyed by NAME,
 *  renaming a row or column has to carry its values across or they are silently orphaned — that
 *  is the one operation here that is easy to get wrong, and the reason these live in a file with
 *  a test rather than inside a component.
 *
 *  Nothing here touches React or the network. Every function returns a new grid.
 */

import { normaliseHeader, normaliseSize } from '@/lib/size-charts'

export type Cells = Record<string, Record<string, string>>

export interface Grid {
  sizes: string[]
  headers: string[]
  cells: Cells
}

export const splitList = (s: string): string[] => s.split(',').map(x => x.trim()).filter(Boolean)

export function gridFromStrings(sizes: string, headers: string, cells: Cells): Grid {
  return { sizes: splitList(sizes).map(normaliseSize), headers: splitList(headers).map(normaliseHeader), cells }
}

export const cellOf = (g: Grid, size: string, header: string): string => g.cells[size]?.[header] ?? ''

/** A name nothing else is using, so a new row or column never collides with an existing key. */
export function freshName(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base
  for (let n = 2; ; n++) if (!taken.includes(`${base} ${n}`)) return `${base} ${n}`
}

const emptyRow = (headers: string[]) => Object.fromEntries(headers.map(h => [h, '']))

export function setCell(g: Grid, size: string, header: string, value: string): Grid {
  return { ...g, cells: { ...g.cells, [size]: { ...(g.cells[size] ?? {}), [header]: value } } }
}

export function insertRow(g: Grid, at: number): Grid {
  const name = freshName('NEW SIZE', g.sizes)
  const sizes = [...g.sizes]; sizes.splice(at, 0, name)
  return { ...g, sizes, cells: { ...g.cells, [name]: emptyRow(g.headers) } }
}

export function deleteRow(g: Grid, idx: number): Grid {
  const gone = g.sizes[idx]
  const cells = { ...g.cells }; delete cells[gone]
  return { ...g, sizes: g.sizes.filter((_, i) => i !== idx), cells }
}

export function insertCol(g: Grid, at: number): Grid {
  const name = freshName('MEASURE', g.headers)
  const headers = [...g.headers]; headers.splice(at, 0, name)
  const cells = Object.fromEntries(Object.entries(g.cells).map(([k, row]) => [k, { ...row, [name]: '' }]))
  return { ...g, headers, cells }
}

export function deleteCol(g: Grid, idx: number): Grid {
  const gone = g.headers[idx]
  const cells = Object.fromEntries(Object.entries(g.cells).map(([k, row]) => {
    const copy = { ...row }; delete copy[gone]; return [k, copy]
  }))
  return { ...g, headers: g.headers.filter((_, i) => i !== idx), cells }
}

/** Rename a row. The values move with it; a rename that left them under the old key would show an
 *  empty row and keep the data invisibly. Renaming onto an existing name is refused. */
export function renameSize(g: Grid, idx: number, raw: string): Grid {
  const name = normaliseSize(raw)
  const old = g.sizes[idx]
  if (!name || name === old || g.sizes.includes(name)) return g
  const cells = { ...g.cells }
  cells[name] = cells[old] ?? {}
  delete cells[old]
  return { ...g, sizes: g.sizes.map((s, i) => i === idx ? name : s), cells }
}

export function renameHeader(g: Grid, idx: number, raw: string): Grid {
  const name = normaliseHeader(raw)
  const old = g.headers[idx]
  if (!name || name === old || g.headers.includes(name)) return g
  const cells = Object.fromEntries(Object.entries(g.cells).map(([k, row]) => {
    const copy = { ...row }; copy[name] = copy[old] ?? ''; delete copy[old]; return [k, copy]
  }))
  return { ...g, headers: g.headers.map((h, i) => i === idx ? name : h), cells }
}

export function swapRows(g: Grid, a: number, b: number): Grid {
  if (b < 0 || b >= g.sizes.length || a < 0 || a >= g.sizes.length) return g
  const sizes = [...g.sizes]; [sizes[a], sizes[b]] = [sizes[b], sizes[a]]
  return { ...g, sizes }
}

export function swapCols(g: Grid, a: number, b: number): Grid {
  if (b < 0 || b >= g.headers.length || a < 0 || a >= g.headers.length) return g
  const headers = [...g.headers]; [headers[a], headers[b]] = [headers[b], headers[a]]
  return { ...g, headers }
}

export function clearValues(g: Grid, scope: 'row' | 'col' | 'all', idx = 0): Grid {
  if (scope === 'all') return { ...g, cells: Object.fromEntries(g.sizes.map(s => [s, emptyRow(g.headers)])) }
  if (scope === 'row') return { ...g, cells: { ...g.cells, [g.sizes[idx]]: emptyRow(g.headers) } }
  const h = g.headers[idx]
  return { ...g, cells: Object.fromEntries(Object.entries(g.cells).map(([k, row]) => [k, { ...row, [h]: '' }])) }
}

/** The grid as tab-separated text, the shape every spreadsheet reads and writes. */
export function toTsv(g: Grid): string {
  return [['SIZE', ...g.headers].join('\t'), ...g.sizes.map(s => [s, ...g.headers.map(h => cellOf(g, s, h))].join('\t'))].join('\n')
}

/* ── pasting ─────────────────────────────────────────────────────────────── */

export interface PasteResult { grid: Grid; rows: number; cols: number }

/** Paste a rectangular block anchored at (rowIdx, colIdx), the way a spreadsheet does.
 *  Returns null for a single value — the browser's own paste handles that better.
 *  The grid grows if the block runs past its edge, because a chart is often pasted before its
 *  sizes have been typed. A copied chart usually carries its size column: if the first pasted
 *  column matches the size labels from this row down, it is treated as that column and skipped. */
/** Clipboard text from Excel and Sheets wraps a cell that contains a quote in quotes and doubles
 *  the inner ones, so 27" arrives as "27""". Unwrap that, then give bare numbers and ranges the
 *  inch mark the rest of the table carries: 27 -> 27", 35 - 36 -> 35" - 36". */
export function cleanCell(raw: string): string {
  let v = raw.trim()
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1).replace(/""/g, '"').trim()
  const num = '\\d+(?:\\.\\d+)?'
  if (new RegExp(`^${num}$`).test(v)) return `${v}"`
  const range = v.match(new RegExp(`^(${num})\\s*[-–]\\s*(${num})$`))
  if (range) return `${range[1]}" - ${range[2]}"`
  return v
}

export function pasteBlock(g: Grid, text: string, rowIdx: number, colIdx: number): PasteResult | null {
  const rows = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(r => r.split('\t'))
  if (!rows.length || (rows.length === 1 && rows[0].length === 1)) return null

  const firstCol = rows.map(r => (r[0] ?? '').trim().toUpperCase())
  const looksLikeSizes = rows.length > 1 && firstCol.every((v, k) => v && v === g.sizes[rowIdx + k])
  const body = looksLikeSizes ? rows.map(r => r.slice(1)) : rows
  const widest = Math.max(...body.map(r => r.length))

  const sizes = [...g.sizes]
  const headers = [...g.headers]
  for (let r = sizes.length; r < rowIdx + body.length; r++) sizes.push(freshName(`SIZE ${r + 1}`, sizes))
  for (let c = headers.length; c < colIdx + widest; c++) headers.push(freshName(`MEASURE ${c + 1}`, headers))

  const cells: Cells = { ...g.cells }
  body.forEach((row, r) => {
    const sz = sizes[rowIdx + r]
    if (!sz) return
    const line = { ...(cells[sz] ?? {}) }
    row.forEach((v, c) => { const h = headers[colIdx + c]; if (h) line[h] = cleanCell(v) })
    cells[sz] = line
  })
  return { grid: { sizes, headers, cells }, rows: body.length, cols: widest }
}

export type ImportResult = { ok: true; grid: Grid } | { ok: false; error: string }

/** Replace the whole grid from a pasted or uploaded table. The first row is read as the
 *  measurement names and the first column as the sizes — the shape of any exported table.
 *  Tabs and commas both work; a CSV and a spreadsheet copy differ only in the separator. */
export function importTable(text: string): ImportResult {
  const lines = text.replace(/\r\n?/g, '\n').trim().split('\n').filter(l => l.trim())
  if (lines.length < 2) return { ok: false, error: 'Need a heading row and at least one size row' }
  const sep = lines[0].includes('\t') ? '\t' : ','
  /* Unwrap CSV quoting only when a cell is actually wrapped in it. A bare trailing quote is an
     inch mark — 35" - 36" — and stripping it corrupts every measurement in the file. */
  const unwrap = (c: string) => c.length >= 2 && c.startsWith('"') && c.endsWith('"') ? c.slice(1, -1).replace(/""/g, '"') : c
  const split = (l: string) => l.split(sep).map(c => unwrap(c.trim()))

  const headers = split(lines[0]).slice(1).map(normaliseHeader).filter(Boolean)
  if (!headers.length) return { ok: false, error: 'No measurement names in the first row' }

  const sizes: string[] = []
  const cells: Cells = {}
  for (const line of lines.slice(1)) {
    const row = split(line)
    const size = normaliseSize(row[0] ?? '')
    if (!size || size === '-' || sizes.includes(size)) continue   // an empty corner cell exports as a dash
    sizes.push(size)
    cells[size] = Object.fromEntries(headers.map((h, k) => [h, cleanCell(row[k + 1] ?? '')]))
  }
  if (!sizes.length) return { ok: false, error: 'No size rows found' }
  return { ok: true, grid: { sizes, headers, cells } }
}

export interface Anomaly { size: string; header: string; prev: string; value: string }

/** Measurements should grow with the size run. A value that drops is nearly always a typo
 *  (32" then 30"), and it is the one error a shopper spots immediately. Ranges compare on their
 *  first number; anything without a number is skipped rather than guessed at. */
export function anomalies(g: Grid, ordered: string[]): Anomaly[] {
  const num = (v: string) => { const m = /(\d+(?:\.\d+)?)/.exec(v || ''); return m ? parseFloat(m[1]) : null }
  const run = ordered.filter(s => g.sizes.includes(s))
  const out: Anomaly[] = []
  for (const h of g.headers) {
    let prevSize = '', prevVal = '', prev: number | null = null
    for (const s of run) {
      const raw = cellOf(g, s, h), n = num(raw)
      if (n === null) continue
      if (prev !== null && n < prev) out.push({ size: s, header: h, prev: `${prevSize} ${prevVal}`.trim(), value: raw })
      prev = n; prevVal = raw; prevSize = s
    }
  }
  return out
}

/** Apply a transform to every value — used by the cm → inches button. */
export function mapCells(g: Grid, fn: (v: string) => string): Grid {
  const cells: Cells = {}
  for (const s of g.sizes) {
    const line: Record<string, string> = {}
    for (const h of g.headers) { const v = cellOf(g, s, h); if (v) line[h] = fn(v) }
    cells[s] = line
  }
  return { ...g, cells }
}
