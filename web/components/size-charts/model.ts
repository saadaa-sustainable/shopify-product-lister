/** Types, formatters and style tokens shared by every piece of the size-chart screen. */

import { orderSizes, newChartId, RULE_LABELS, type ChartTable, type ChartRule, type RuleKind, type MatchMode } from '@/lib/size-charts'

export interface ChartRow {
  id: string
  name: string | null
  note: string | null
  headers: string[]
  sizes: string[]
  table: ChartTable
  rules: ChartRule[]
  match: MatchMode
  updatedAt: string | null
  /** ACTIVE products carrying this chart. */
  products: number
  /** Unpublished products carrying it — assigned, not live yet. */
  productsDraft: number
  hasDraft: boolean
  /** Set when the chart is gone from the theme and only its history remains. */
  deleted?: { at: string; by: string } | null
}

export interface Payload {
  theme: string
  charts: ChartRow[]
  dangling: { id: string; products: number }[]
  productsTotal: number
  productsUnassigned: number
  /** Products marked as never needing a chart. */
  productsExempt?: number
  /** chart id -> other live charts whose conditions carry the same term. */
  overlaps?: Record<string, Overlap[]>
}

/** What the editor holds. Sizes and headers stay comma strings because the bulk fields edit
 *  them directly; the grid library parses them on the way in and re-joins on the way out. */
export interface Draft {
  id: string
  name: string
  note: string
  sizes: string
  headers: string
  cells: Record<string, Record<string, string>>
  rules: ChartRule[]
  match: MatchMode
  isNew: boolean
}

export interface HistorySnap { headers: string[]; rows: Record<string, Record<string, string>>; name?: string; note?: string }

export interface HistoryEntry {
  at: string
  by: string
  action: string
  changes: string[]
  before: HistorySnap | null
  after: HistorySnap | null
  products?: { id: string; title: string; adminUrl?: string | null; image?: string | null }[]
}

export interface ProductLite { id: string; title: string; image: string | null; adminUrl: string | null; status?: string; productType?: string; storeUrl?: string }
export interface ProductChartHit { id: string; title: string; image: string | null; chartId: string | null; adminUrl: string | null; storeUrl?: string }
export type Conflict = { id: string; title: string; chartId: string; chartName: string; adminUrl: string | null }
export type Matched = { count: number; products: ProductLite[]; conflicts: Conflict[]; sizes?: string[] }
export type Overlap = { id: string; name: string; rule: string }
export type DriftReport = { count: number; products: { id: string; title: string; chartId: string; reason: string; adminUrl?: string | null }[]; kind?: 'drift' | 'wrong-chart' }

export type Busy = null | 'save' | 'publish' | 'apply' | 'delete' | 'drift' | 'resync' | 'duplicate' | 'unpublish'
export type StatusFilter = 'all' | 'draft' | 'assigned' | 'unassigned' | 'deleted'
export type SortKey = 'updated' | 'products' | 'name'

/** A write that must be confirmed before it runs — every Shopify mutation goes through one. */
export interface PendingWrite { title: string; detail: string; run: () => Promise<void> | void; diff?: string[] }

/** Starting points for a new chart: the size runs and measurements Saadaa actually uses. */
export interface ChartTemplate { id: string; label: string; hint: string; sizes: string; headers: string; note: string }
export const TEMPLATES: ChartTemplate[] = [
  { id: 'women-bottoms', label: 'Women bottoms', hint: 'WAIST · HIP · LENGTH', sizes: 'XS, S, M, L, XL, 2XL, 3XL', headers: 'WAIST, HIP, LENGTH', note: 'NOTE - This Size chart is according to the body measurement.' },
  { id: 'women-tops', label: 'Women tops', hint: 'BUST · WAIST · HIP · LENGTH', sizes: 'XS, S, M, L, XL, 2XL, 3XL', headers: 'BUST, WAIST, HIP, LENGTH', note: 'NOTE - This Size chart is according to the body measurement.' },
  { id: 'men-tops', label: 'Men tops', hint: 'CHEST · SHOULDER · LENGTH · SLEEVE', sizes: 'S, M, L, XL, 2XL, 3XL', headers: 'CHEST, SHOULDER, LENGTH, SLEEVE', note: 'NOTE - This Size chart is according to the body measurement.' },
  { id: 'men-bottoms', label: 'Men bottoms', hint: 'WAIST · HIP · LENGTH · INSEAM', sizes: 'S, M, L, XL, 2XL, 3XL', headers: 'WAIST, HIP, LENGTH, INSEAM', note: 'NOTE - This Size chart is according to the body measurement.' },
]

export const draftFrom = (c: ChartRow): Draft => ({
  id: c.id,
  name: c.name ?? '',
  note: c.note ?? '',
  sizes: orderSizes(c.sizes).join(', '),
  headers: c.headers.join(', '),
  cells: c.table.rows,
  rules: c.rules ?? [],
  match: c.match ?? 'any',
  isNew: false,
})

export const blankDraft = (): Draft => ({
  id: newChartId(), name: '', note: 'NOTE - This Size chart is according to body measurement.',
  sizes: 'S, M, L, XL, 2XL', headers: 'BUST, HIP, LENGTH',
  cells: {}, rules: [{ kind: 'tag', value: '' }], match: 'any', isNew: true,
})

export const ruleSummary = (r: ChartRule) => r.kind === 'all' ? 'All products' : `${RULE_LABELS[r.kind]}: ${r.value}`

/** "3 hours ago" — no verb, so it reads the same after "updated" or on its own. */
export function ago(iso: string | null): string | null {
  if (!iso) return null
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`
  const days = Math.round(hrs / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/* ── style tokens ──────────────────────────────────────────────────────────
 *  One place for the recurring class strings, so the list, the editor and the panel agree. */

/* One neutral chip for every rule kind: the label already says what kind it is (unslop 5 Nov 2026). */
const RULE_CHIP: Record<RuleKind, string> = {
  tag: 'border-[var(--k-line)] bg-[var(--k-chip-bg)] text-[var(--k-ink-3)]',
  collection: 'border-[var(--k-line)] bg-[var(--k-chip-bg)] text-[var(--k-ink-3)]',
  product: 'border-[var(--k-line)] bg-[var(--k-chip-bg)] text-[var(--k-ink-3)]',
  type: 'border-[var(--k-line)] bg-[var(--k-chip-bg)] text-[var(--k-ink-3)]',
  vendor: 'border-[var(--k-line)] bg-[var(--k-chip-bg)] text-[var(--k-ink-3)]',
  all: 'border-[var(--k-line)] bg-[var(--k-chip-bg)] text-[var(--k-ink-3)]',
}
export const chipFor = (k: RuleKind) => `inline-flex max-w-full items-center truncate rounded-full border px-2 py-0.5 text-[11.5px] font-medium ${RULE_CHIP[k]}`

/* Screen chrome moved to lib/ui-chrome.ts (2026-09-18) so the Bundles screen could use the same
   card padding, field borders and label sizes instead of copying them. Re-exported here so every
   existing import in this folder keeps working unchanged. */
export { TOOLBTN, FIELD, CARD, CARD_HEAD, CARD_BODY, EYEBROW, H_CARD, SUB } from '@/lib/ui-chrome'
