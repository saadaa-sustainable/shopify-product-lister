/** Per-chart edit history: who changed what, when, and what it looked like before.
 *
 *  Kiwi shows only "updated N hours ago". We keep the actual diff, so a wrong measurement can be
 *  traced and restored instead of guessed at. Stored in the shop metafield
 *  `custom.size_chart_history` — a map of chart id -> newest-first entries.
 */

import type { ChartTable, ChartRule, MatchMode } from '@/lib/size-charts'

export const HISTORY_METAFIELD = { namespace: 'custom', key: 'size_chart_history', type: 'json' } as const

/** Shop metafields cap out; keeping the last 25 per chart is months of real editing. */
export const HISTORY_PER_CHART = 25

export type HistoryAction = 'created' | 'saved' | 'published' | 'unpublished' | 'applied' | 'deleted' | 'duplicated' | 'reapplied'

export interface HistorySnapshot {
  headers: string[]
  rows: Record<string, Record<string, string>>
  name?: string
  note?: string
  rules?: ChartRule[]
  match?: MatchMode
}

export interface HistoryEntry {
  at: string
  by: string
  action: HistoryAction
  /** Human summary, e.g. "M · WAIST 32" - 34" → 33" - 35"". */
  changes: string[]
  before: HistorySnapshot | null
  after: HistorySnapshot | null
  /** The products an apply / delete touched, so the timeline names them instead of counting them. */
  products?: { id: string; title: string; adminUrl?: string | null; image?: string | null }[]
}

export type HistoryMap = Record<string, HistoryEntry[]>

const snap = (t: ChartTable | undefined | null): HistorySnapshot | null => t ? {
  headers: t.headers, rows: t.rows,
  ...(t.name ? { name: t.name } : {}),
  ...(t.note ? { note: t.note } : {}),
  ...(t.rules ? { rules: t.rules } : {}),
  ...(t.match ? { match: t.match } : {}),
} : null

const ruleText = (r: ChartRule) => `${r.kind}:${r.value}`

/** What actually changed, in the words a merchant would use. */
export function describe(before: ChartTable | null | undefined, after: ChartTable | null | undefined): string[] {
  const out: string[] = []
  if (!before && after) return ['Chart created']
  if (before && !after) return ['Chart removed']
  if (!before || !after) return out

  if ((before.name ?? '') !== (after.name ?? '')) out.push(`Name: “${before.name ?? '—'}” → “${after.name ?? '—'}”`)
  if ((before.note ?? '') !== (after.note ?? '')) out.push(`Note: “${before.note ?? '—'}” → “${after.note ?? '—'}”`)

  const addedCols = after.headers.filter(h => !before.headers.includes(h))
  const goneCols = before.headers.filter(h => !after.headers.includes(h))
  if (addedCols.length) out.push(`Measurement added: ${addedCols.join(', ')}`)
  if (goneCols.length) out.push(`Measurement removed: ${goneCols.join(', ')}`)

  const beforeSizes = Object.keys(before.rows), afterSizes = Object.keys(after.rows)
  const addedSizes = afterSizes.filter(s => !beforeSizes.includes(s))
  const goneSizes = beforeSizes.filter(s => !afterSizes.includes(s))
  if (addedSizes.length) out.push(`Size added: ${addedSizes.join(', ')}`)
  if (goneSizes.length) out.push(`Size removed: ${goneSizes.join(', ')}`)

  for (const size of afterSizes) {
    if (!beforeSizes.includes(size)) continue
    for (const h of after.headers) {
      if (!before.headers.includes(h)) continue
      const b = before.rows[size]?.[h] ?? ''
      const a = after.rows[size]?.[h] ?? ''
      if (b !== a) out.push(`${size} · ${h}: ${b || '—'} → ${a || '—'}`)
    }
  }

  const bRules = (before.rules ?? []).map(ruleText)
  const aRules = (after.rules ?? []).map(ruleText)
  const addedRules = aRules.filter(r => !bRules.includes(r))
  const goneRules = bRules.filter(r => !aRules.includes(r))
  if (addedRules.length) out.push(`Condition added: ${addedRules.join(', ')}`)
  if (goneRules.length) out.push(`Condition removed: ${goneRules.join(', ')}`)
  if ((before.match ?? 'any') !== (after.match ?? 'any')) out.push(`Match mode: ${before.match ?? 'any'} → ${after.match ?? 'any'}`)

  return out
}

export function appendEntry(
  history: HistoryMap,
  chartId: string,
  entry: { by: string; action: HistoryAction; before?: ChartTable | null; after?: ChartTable | null; changes?: string[]; products?: { id: string; title: string; adminUrl?: string | null; image?: string | null }[] },
): HistoryMap {
  const changes = entry.changes ?? describe(entry.before, entry.after)
  const list = history[chartId] ?? []
  list.unshift({
    at: new Date().toISOString(),
    by: entry.by,
    action: entry.action,
    changes,
    before: snap(entry.before),
    after: snap(entry.after),
    ...(entry.products?.length ? { products: entry.products.slice(0, 100).map(x => ({ id: x.id, title: x.title, ...(x.adminUrl ? { adminUrl: x.adminUrl } : {}), ...(x.image ? { image: x.image } : {}) })) } : {}),
  })
  history[chartId] = list.slice(0, HISTORY_PER_CHART)
  return history
}
