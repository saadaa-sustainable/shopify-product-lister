// The website team's master change log ("Master Change Log 2.0" in Google Sheets) — row normalising
// and filtering for /changelog. Pure: no Google or Next imports, so the page and the tests share it.
// Columns A–M: Reported On · Resolved On · Time · Page / Module · Impact Area · Change Description ·
// Code change (files) · Changed By · Status · Stage · Before · After · Changelog Doc.

export const MASTER_CHANGELOG_TAB = 'Master Change Log 2.0'
export const MASTER_CHANGELOG_GID = 2033226732
const DEFAULT_SHEET_ID = '1svmsaU2ixm8rL0gYO3jmZGvOqRZ5h_3pTz9NNjxwxxI'

export function masterChangelogSheetId(): string {
  return process.env.MASTER_CHANGELOG_SHEET_ID || DEFAULT_SHEET_ID
}

export function sheetUrl(sheetId: string, row?: number): string {
  return `https://docs.google.com/spreadsheets/d/${sheetId}/edit#gid=${MASTER_CHANGELOG_GID}${row ? `&range=A${row}` : ''}`
}

export interface ChangelogEntry {
  /** 1-based sheet row, for linking back. */
  row: number
  /** YYYY-MM-DD the change belongs to: Resolved On, else Reported On; '' when neither parses. */
  day: string
  reportedOn: string
  resolvedOn: string
  /** "2:46 PM", or '' on rows without a time. */
  time: string
  /** Day + time in IST as epoch ms (midnight when there is no time); 0 when there is no day. */
  ts: number
  /** Page / Module exactly as the sheet has it (trimmed). */
  page: string
  /** `page` cleaned for display and grouping — see pageLabel(). Filters and counts use this. */
  pageLabel: string
  impact: string
  description: string
  files: string[]
  by: string
  status: string
  stage: string
  before: string
  after: string
  doc: { label: string; url: string } | null
  /** The Time cell is often a HYPERLINK to the code change. */
  codeUrl: string
  /** Clean columns N–U (shared spec ~/Documents/standards/MASTER-CHANGE-LOG.md); '' on rows not cleaned yet. */
  type: string
  cleanTitle: string
  cleanSummary: string
  version: string
  styleCodes: string[]
  visibility: string
  madeIn: string
}

const IST = 330 * 60_000
const DAY = 86_400_000
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const text = (v: unknown) => String(v ?? '').replace(/\r\n?/g, '\n').trim()
const oneLine = (v: unknown) => text(v).replace(/\s+/g, ' ')

function ymd(y: number, m: number, d: number): string {
  const t = new Date(Date.UTC(y, m - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return ''
  return t.toISOString().slice(0, 10)
}

/** "2026-10-03", "3/10/2026" (day first), "3 October 2026", "Oct 3, 2026" → "2026-10-03"; else ''. */
export function parseDay(raw: unknown): string {
  const s = oneLine(raw)
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  if (m) return ymd(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/)
  if (m) return ymd(+m[3], +m[2], +m[1])
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4})\b/i)
  if (m) return ymd(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1])
  m = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i)
  if (m) return ymd(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2])
  return ''
}

/** "2:46 PM", "14:46", "2.46pm", "2:46:00 PM" → minutes past midnight + a "2:46 PM" label. */
export function parseTime(raw: unknown): { minutes: number; label: string } | null {
  const m = oneLine(raw).match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap])\.?m?\.?$/i) ?? oneLine(raw).match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?()$/)
  if (!m) return null
  let h = +m[1]
  const min = +m[2]
  const ap = m[3]?.toLowerCase()
  if (min > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null
  if (ap) h = (h % 12) + (ap === 'p' ? 12 : 0)
  return { minutes: h * 60 + min, label: `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
}

/** `=HYPERLINK("url","label")` (the sheet's Time and Doc cells) or a bare URL → its parts. */
export function hyperlinkOf(raw: unknown): { url: string; label: string } | null {
  const s = text(raw)
  const f = s.match(/^=HYPERLINK\(\s*"([^"]+)"\s*(?:[,;]\s*"([^"]*)"\s*)?\)$/i)
  if (f) return { url: f[1], label: f[2] ?? '' }
  return /^https?:\/\/\S+$/i.test(s) ? { url: s, label: '' } : null
}

const isUrl = (s: string) => /^https?:\/\//i.test(s)

/**
 * Sheet values (A1:U, formatted, header in row 1) → entries, newest first. N–U are the clean columns.
 * `links` are the same sheet's Time (C) and Doc (M) columns read as formulas, so HYPERLINK targets
 * survive; both are optional.
 */
export function normaliseRows(values: unknown[][], links: { time?: unknown[][]; doc?: unknown[][] } = {}): ChangelogEntry[] {
  const out: ChangelogEntry[] = []
  for (let i = 1; i < values.length; i++) {
    const r = values[i] ?? []
    if (!r.some(c => text(c))) continue
    const reportedOn = parseDay(r[0])
    const resolvedOn = parseDay(r[1])
    const day = resolvedOn || reportedOn
    const t = parseTime(r[2])
    const [y, mo, d] = day.split('-').map(Number)
    const docLabel = oneLine(r[12])
    const docLink = hyperlinkOf(links.doc?.[i]?.[0])
    const docUrl = docLink?.url || (isUrl(docLabel) ? docLabel : '')
    const label = isUrl(docLabel) ? docLink?.label ?? '' : docLabel
    out.push({
      row: i + 1,
      day,
      reportedOn,
      resolvedOn,
      time: t?.label ?? '',
      ts: day ? Date.UTC(y, mo - 1, d) + (t?.minutes ?? 0) * 60_000 - IST : 0,
      page: oneLine(r[3]),
      pageLabel: '',
      impact: text(r[4]),
      description: text(r[5]),
      files: [...new Set(text(r[6]).split(/[\n,;]+/).map(f => f.trim()).filter(Boolean))],
      by: oneLine(r[7]),
      status: oneLine(r[8]),
      stage: oneLine(r[9]),
      before: text(r[10]),
      after: text(r[11]),
      doc: docLabel || docUrl ? { label, url: docUrl } : null,
      codeUrl: hyperlinkOf(links.time?.[i]?.[0])?.url ?? '',
      type: oneLine(r[13]),
      cleanTitle: oneLine(r[14]),
      cleanSummary: text(r[15]),
      version: oneLine(r[16]),
      styleCodes: oneLine(r[17]).split(/\s*,\s*/).filter(Boolean),
      visibility: oneLine(r[18]),
      madeIn: oneLine(r[19]),
    })
  }
  // A person's name typed into Page / Module is a mis-entry, so labels need everyone in column H first.
  const people = new Set(out.map(e => e.by.toLowerCase()).filter(Boolean))
  for (const e of out) e.pageLabel = pageLabel(e.page, people)
  return out.sort((a, b) => b.ts - a.ts || b.row - a.row)
}

const KIND: Record<string, string> = { collections: 'Collection', pages: 'Page', products: 'Product', blogs: 'Blog' }

/**
 * Page / Module (425 hand-typed variants) → a short label:
 * '' or a person's name → "General"; "/collections/x?view=y" → "Collection · x · view y";
 * "name preview /collections/…" → "name"; trailing " preview" dropped.
 */
export function pageLabel(raw: string, people: Set<string> = new Set()): string {
  let s = oneLine(raw)
  if (!s || people.has(s.toLowerCase())) return 'General'
  const view = (q: string) => new URLSearchParams(q.slice(1)).get('view')
  const m = s.match(/(^|\s)\/(collections|pages|products|blogs)\/([^\s?#]+)(\?\S*)?/i)
  if (m) {
    const lead = s.slice(0, m.index).trim().replace(/\s+preview$/i, '').trim()
    if (lead) return lead
    const v = m[4] ? view(m[4]) : null
    return `${KIND[m[2].toLowerCase()]} · ${m[3]}${v ? ` · view ${v}` : ''}`
  }
  const q = s.match(/\?\S*$/)
  if (q) {
    const v = view(q[0])
    s = s.slice(0, q.index).trim() + (v ? ` · view ${v}` : '')
  }
  return s.replace(/\s+preview$/i, '').trim() || 'General'
}

/** Labels longer than `max` get an ellipsis; show the full one in a title attribute. */
export const clip = (s: string, max = 32) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)

const TITLE_MAX = 90
const trimEnd = (s: string) => s.replace(/[\s.,;:—–-]+$/, '')

/**
 * Description → a short title and the rest. "Title — detail" (697 of 1,032 rows) splits on the
 * em dash; otherwise the first sentence or line is the title. A title longer than ~90 characters
 * is cut at a word, and then the summary carries the whole description so nothing is lost.
 */
export function splitTitle(description: string): { title: string; summary: string } {
  const d = description.trim()
  if (!d) return { title: '', summary: '' }
  const nl = d.indexOf('\n')
  const line1 = nl < 0 ? d : d.slice(0, nl)
  const dash = line1.indexOf(' — ')
  let title: string, summary: string
  if (dash > 0) {
    title = line1.slice(0, dash)
    summary = d.slice(dash + 3).trim()
  } else {
    const dot = line1.search(/[.!?]\s/)
    title = dot > 0 ? line1.slice(0, dot + 1) : line1
    summary = d.slice(title.length).trim()
  }
  title = trimEnd(title.trim())
  if (title.length > TITLE_MAX) {
    const cut = title.lastIndexOf(' ', TITLE_MAX)
    return { title: `${trimEnd(title.slice(0, cut > 40 ? cut : TITLE_MAX))}…`, summary: d }
  }
  return { title, summary }
}

/** Paths and theme file names inside prose, so they can be shown as identifiers. */
const ID_RE = /((?<![\w/])\/[a-z][\w-]*(?:\/[\w<>.-]+)+(?:\?[\w=&.-]+)?|(?<![\w/.-])[\w./-]*[\w-]\.(?:liquid|json|js|css)\b)/gi
// Full URLs become links; trailing punctuation stays outside the link.
const URL_RE = /(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/g

export function splitIds(text: string): { id: boolean; url?: boolean; text: string }[] {
  return text.split(URL_RE).flatMap((t, i) => i % 2 === 1
    ? [{ id: false, url: true, text: t }]
    : t.split(ID_RE).map((s, k) => ({ id: k % 2 === 1, text: s }))).filter(p => p.text)
}

// ── Filtering ────────────────────────────────────────────────

export const RANGES = [
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'All time' },
] as const
export type RangeKey = (typeof RANGES)[number]['key']

export interface ChangelogFilters {
  q?: string
  /** Multi-select: a row passes when its value is any of these (empty = no filter). */
  pages?: string[]
  people?: string[]
  stages?: string[]
  range?: string
}

/** The IST calendar day of an instant, as YYYY-MM-DD. */
export const istDay = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10)
const istMidnight = (day: string) => Date.parse(`${day}T00:00:00Z`) - IST

/** Earliest ts a range lets through; 0 = no limit. Day ranges include today. */
export function rangeStart(range: string | undefined, now = Date.now()): number {
  const today = istMidnight(istDay(now))
  if (range === '7d') return today - 6 * DAY
  if (range === '30d') return today - 29 * DAY
  if (range === 'year') return istMidnight(`${istDay(now).slice(0, 4)}-01-01`)
  return 0
}

export function filterEntries(entries: ChangelogEntry[], f: ChangelogFilters, now = Date.now()): ChangelogEntry[] {
  const from = rangeStart(f.range, now)
  const words = (f.q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter(e => {
    if (from && e.ts < from) return false
    if (f.pages?.length && !f.pages.includes(e.pageLabel)) return false
    if (f.people?.length && !f.people.includes(e.by)) return false
    if (f.stages?.length && !f.stages.includes(e.stage)) return false
    if (!words.length) return true
    const hay = [e.description, e.page, e.pageLabel, e.impact, e.files.join(' '), e.before, e.after].join('\n').toLowerCase()
    return words.every(w => hay.includes(w))
  })
}

/** Distinct non-blank values of a column, most frequent first (ties alphabetical). */
export function countBy(entries: ChangelogEntry[], key: 'pageLabel' | 'by' | 'stage'): { value: string; count: number }[] {
  const n = new Map<string, number>()
  for (const e of entries) if (e[key]) n.set(e[key], (n.get(e[key]) ?? 0) + 1)
  return [...n].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
}

/** Changes in the current IST calendar month and the page changed most in it. */
export function monthStats(entries: ChangelogEntry[], now = Date.now()) {
  const from = istMidnight(`${istDay(now).slice(0, 7)}-01`)
  const month = entries.filter(e => e.ts >= from)
  return { count: month.length, topPage: countBy(month, 'pageLabel')[0] ?? null }
}

/**
 * Changes per 7-day bucket for the last `weeks` weeks, oldest first; the last bucket is the
 * 7 days ending today (IST). `start` is the bucket's first day.
 */
export function weeklyCounts(entries: ChangelogEntry[], now = Date.now(), weeks = 12): { start: string; count: number }[] {
  const end = istMidnight(istDay(now)) + DAY
  const out = Array.from({ length: weeks }, (_, i) => ({ start: istDay(end - (weeks - i) * 7 * DAY), count: 0 }))
  for (const e of entries) {
    if (!e.ts || e.ts >= end) continue
    const i = weeks - 1 - Math.floor((end - 1 - e.ts) / (7 * DAY))
    if (i >= 0) out[i].count++
  }
  return out
}

/** Changes per IST day for the last `days` days, oldest first; the last entry is today. */
export function dailyCounts(entries: ChangelogEntry[], now = Date.now(), days = 30): { day: string; count: number }[] {
  const today = istMidnight(istDay(now))
  const out = Array.from({ length: days }, (_, i) => ({ day: istDay(today - (days - 1 - i) * DAY), count: 0 }))
  const at = new Map(out.map((d, i) => [d.day, i]))
  for (const e of entries) {
    const i = at.get(e.day)
    if (i !== undefined) out[i].count++
  }
  return out
}

/**
 * Points → a smooth SVG path (Catmull-Rom as cubic Béziers). Control points are clamped to
 * `baseline` so the curve never dips below zero between two quiet days.
 */
export function smoothPath(pts: [number, number][], baseline: number): string {
  if (!pts.length) return ''
  const f = (n: number) => n.toFixed(1)
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = Math.min(baseline, p1[1] + (p2[1] - p0[1]) / 6)
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = Math.min(baseline, p2[1] - (p3[1] - p1[1]) / 6)
    d += ` C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2[0])} ${f(p2[1])}`
  }
  return d
}

/** Muted hues that read on both the light and dark canvas; a page keeps its colour across visits. */
const PAGE_HUES = ['#5B8DB8', '#4E9A84', '#B5893A', '#8A7BB8', '#C46F5A', '#6E9A4E', '#B86F96', '#7A8C99']
export function pageHue(page: string): string {
  let h = 0
  for (const c of page) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PAGE_HUES[h % PAGE_HUES.length]
}

// ── Labels ───────────────────────────────────────────────────

/** "Today" / "Yesterday" / "3 Oct 2026"; '' → "No date". */
export function dayLabel(day: string, now = Date.now()): string {
  if (!day) return 'No date'
  const today = istDay(now)
  if (day === today) return 'Today'
  if (day === istDay(now - DAY)) return 'Yesterday'
  const [y, m, d] = day.split('-').map(Number)
  const mon = MONTHS[m - 1]
  return `${d} ${mon[0].toUpperCase()}${mon.slice(1)} ${y}`
}

/** "12 min ago" / "3 h ago" when the row has a time; day-level wording when it does not. */
export function agoLabel(e: ChangelogEntry, now = Date.now()): string {
  if (!e.day) return 'date unknown'
  const days = Math.round((istMidnight(istDay(now)) - istMidnight(e.day)) / DAY)
  if (e.time && days <= 1) {
    const min = Math.max(0, Math.round((now - e.ts) / 60_000))
    if (min < 1) return 'just now'
    if (min < 60) return `${min} min ago`
    if (min < 24 * 60) return `${Math.round(min / 60)} h ago`
  }
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}

export const firstLine = (s: string) => s.split('\n').find(l => l.trim())?.trim() ?? ''

/**
 * Description → prose and code blocks. ``` fences win; otherwise a paragraph that looks like
 * markup or code is shown monospaced.
 * ponytail: the "looks like code" test is a heuristic — switch to fences-only if it misfires.
 */
export function splitCode(s: string): { code: boolean; text: string }[] {
  if (s.includes('```')) {
    return s.split(/```[a-z]*\n?/i).map((t, i) => ({ code: i % 2 === 1, text: t.replace(/^\n+|\n+$/g, '') })).filter(p => p.text)
  }
  return s.split(/\n\s*\n/).map(t => ({ code: /\{%|\{\{|<\/[a-z]|<[a-z][\w-]*\s[^>]*=|=>|;\s*$|^ {2,}\S/im.test(t), text: t })).filter(p => p.text.trim())
}
