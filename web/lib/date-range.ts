/** Date ranges as IST calendar days ('YYYY-MM-DD'; '' = open end), for kit/DateRangePicker and the ₹5,000+ tab's
 *  period. Plain UTC Date math on day strings: no date library, no local time zone. Client-safe. */

export interface DateRange { from: string; to: string }
export const NO_RANGE: DateRange = { from: '', to: '' }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const day = (s: string) => new Date(`${s}T00:00:00Z`)
const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** A real calendar day written YYYY-MM-DD ("2026-02-30" is not). */
export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(day(s).getTime()) && ymd(day(s)) === s
export const addDays = (s: string, n: number) => { const d = day(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d) }
export const monthStart = (s: string) => `${s.slice(0, 7)}-01`
/** First day of the month n months from s's month. */
export const addMonths = (s: string, n: number) => { const d = day(monthStart(s)); d.setUTCMonth(d.getUTCMonth() + n); return ymd(d) }
export const monthEnd = (s: string) => addDays(addMonths(s, 1), -1)

/** The days shown for a month, whole weeks Sunday → Saturday (days of other months included). */
export function monthGrid(s: string): string[] {
  const first = monthStart(s), last = monthEnd(s)
  const start = addDays(first, -day(first).getUTCDay()), end = addDays(last, 6 - day(last).getUTCDay())
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

export const PRESETS: { id: string; label: string; range: (today: string) => DateRange }[] = [
  { id: 'lifetime', label: 'Lifetime', range: () => NO_RANGE },
  { id: '30', label: 'Last 30 days', range: t => ({ from: addDays(t, -29), to: t }) },
  { id: '90', label: 'Last 90 days', range: t => ({ from: addDays(t, -89), to: t }) },
  { id: '180', label: 'Last 180 days', range: t => ({ from: addDays(t, -179), to: t }) },
  { id: 'month', label: 'This month', range: t => ({ from: monthStart(t), to: t }) },
  { id: 'last-month', label: 'Last month', range: t => ({ from: addMonths(t, -1), to: addDays(monthStart(t), -1) }) },
  { id: 'year', label: 'This year', range: t => ({ from: `${t.slice(0, 4)}-01-01`, to: t }) },
  { id: 'last-year', label: 'Last year', range: t => { const y = Number(t.slice(0, 4)) - 1; return { from: `${y}-01-01`, to: `${y}-12-31` } } },
]

/** "1 Mar 2026"; `year: false` → "1 Mar". */
export const dayLabel = (s: string, year = true) => `${Number(s.slice(8))} ${MON[Number(s.slice(5, 7)) - 1]}${year ? ` ${s.slice(0, 4)}` : ''}`

/** For a sentence: "between 1 Jan and 31 Mar 2026", "on 5 Mar 2026", "since 1 Jan 2026", "until 31 Mar 2026"; '' = lifetime. */
export function rangePhrase({ from, to }: DateRange): string {
  if (from && to) return from === to ? `on ${dayLabel(from)}` : `between ${dayLabel(from, from.slice(0, 4) !== to.slice(0, 4))} and ${dayLabel(to)}`
  return from ? `since ${dayLabel(from)}` : to ? `until ${dayLabel(to)}` : ''
}

/** The trigger's text: a preset's name when the range is one, else "1 Jan – 31 Mar 2026"; empty = "Lifetime". */
export function rangeLabel(r: DateRange, today: string): string {
  const p = PRESETS.find(x => { const v = x.range(today); return v.from === r.from && v.to === r.to })
  if (p) return p.label
  if (r.from && r.to) return r.from === r.to ? dayLabel(r.from) : `${dayLabel(r.from, r.from.slice(0, 4) !== r.to.slice(0, 4))} – ${dayLabel(r.to)}`
  return r.from ? `Since ${dayLabel(r.from)}` : `Until ${dayLabel(r.to)}`
}

/** IST days → timestamptz bounds: from 00:00:00.000 IST, to 23:59:59.999 IST (both inclusive); open end = null. */
export const rangeBounds = ({ from, to }: DateRange) => ({
  from: from ? new Date(`${from}T00:00:00.000+05:30`).toISOString() : null,
  to: to ? new Date(`${to}T23:59:59.999+05:30`).toISOString() : null,
})

/** ?from=&to= → a range. Each is optional; when given it must be a real YYYY-MM-DD day no later than `today`, and
 *  from ≤ to. Anything else → null (the API answers 400; the page falls back to lifetime). */
export function rangeParams(p: URLSearchParams, today: string): DateRange | null {
  const from = p.get('from') ?? '', to = p.get('to') ?? ''
  for (const s of [from, to]) if (s && (!isYmd(s) || s > today)) return null
  return from && to && from > to ? null : { from, to }
}
