import { cdnImg } from '@/lib/cdn'
import { nextRun } from '@/lib/subpage-text'
import type { JobRunRow } from '@/lib/lister-db'
import type { ColourMove, PageDiff } from '@/lib/subpage-snapshots'
import type { SnapDiff } from '@/lib/dhv2-home-snap'

/** Pure view helpers for the Nightly jobs page and the Home "Tonight" panel: job_runs rows and
 *  their summaries (whatever each task route answered) → the lines, pills and squares on screen. */

/** Vercel's function limit for the nightly, and the per-task abort in app/api/cron/nightly. */
export const LIMIT_S = 300
export const TASK_CAP_S = 270
export const ALERT_TO = 'devesh@saadaa.in'

export interface TaskMeta { title: string; short: string; does: string; writes: string }

/** Known tasks, in display order. A key missing here still shows, last, with a generic text. */
export const TASK_META: Record<string, TaskMeta> = {
  'nightly.size_charts': {
    title: 'Size charts on new products', short: 'Size charts',
    does: 'Re-applies the right size chart to every product, so new listings get their chart without anyone opening Size Charts.',
    writes: 'product size-chart metafields',
  },
  'nightly.most_loved_tabs': {
    title: 'Most Loved tabs', short: 'Most Loved tabs',
    does: 'Ranks the Top, Best and Price Drop tabs from sales and stock and publishes them to the live theme.',
    writes: 'assets/saw-tabs.json (live theme)',
  },
  'nightly.discover_map': {
    title: 'Discover map', short: 'Discover map',
    does: 'Rebuilds the Discover product map used on collection pages and publishes it.',
    writes: 'assets/discover-map.json (live theme)',
  },
  'nightly.loox_reviews': {
    title: 'Loox ratings per product', short: 'Loox reviews',
    does: 'Reads each product’s own Loox rating and count. 200 s budget per night; the next night continues where this one stopped.',
    writes: 'custom.review_rating + custom.review_count',
  },
  'nightly.subpages': {
    title: 'Shop All sub-page product files', short: 'Shop All sub-pages',
    does: 'Re-ranks each Shop All category page by 30-day sales and live stock and rewrites its product file when it changed.',
    writes: 'assets/saw3-catalog-shop-all-*.json (live theme)',
  },
  'nightly.broken_inventory': {
    title: 'Broken Inventory collection', short: 'Broken Inventory',
    does: 'Tags products with half their sizes sold out (some still left), untags recovered ones, and orders the collection goodbye edition first, best-selling within.',
    writes: 'broken-inventory product tag + Broken Inventory collection order',
  },
  'nightly.sagun_gift_cards': {
    title: 'Saadaa Sagun gift cards', short: 'Sagun gift cards',
    does: 'Issues the ₹500 Saadaa Sagun gift card (60 days, emailed by Shopify) on delivered orders with the GoKwik freebie line while the program is live, deactivates it on orders cancelled or refunded since, and mirrors every store gift card into the Lister DB.',
    writes: 'gift cards + sagun-gc-sent / sagun-gc-revoked order tags + custom.sagun_gift_card_id; Lister DB gift_cards, gift_card_orders, gift_card_events',
  },
  'nightly.gift_card_customers': {
    title: '₹5,000+ customer tables', short: '₹5,000+ customers',
    does: 'Reads the orders updated since the last run and refreshes the ₹5,000+ customers tables: totals without cancelled, RTO and refunded orders, and customers newly over ₹5,000. 200 s budget per night; the next night continues where this one stopped.',
    writes: 'Lister DB gift_card_customers + gift_card_customer_orders (nothing in Shopify)',
  },
  'nightly.wallet_sync': {
    title: 'Wallet store credit sync', short: 'Wallet sync',
    does: 'Rereads each wallet customer\'s Shopify store credit history (spent at checkout, expired, reverted, added in Shopify) into the ledger, refreshes balances and what expires in 30 days, and sends again any Lister add or deduct with no answer from Shopify after checking it is not already there.',
    writes: 'Lister DB wallet_lines + wallet_accounts; Shopify store credit only for a pending line Shopify does not have',
  },
  'nightly.dhv2_snapshots': {
    title: 'Dhanteras page snapshots', short: 'Dhanteras snapshots',
    does: 'Re-ranks the Dhanteras home shop tabs (one card per style: full size run, best seller, stock, no colour twice) and the Pick Any bundles, and writes the snapshot the page reads instead of live API calls.',
    writes: 'assets/dhv2-home-snap.json + snippets/dhv2-home-first.liquid (published theme + running A/B themes)',
  },
  'nightly.customer_count': {
    title: 'Customer count', short: 'Customer count',
    does: 'Counts the customers with at least one order and stores it for the site\'s "X customers" messaging (header strip, ticker, cart, offer banner, stats). A drop of more than 10% is refused as a bad read.',
    writes: 'shop metafield custom.customer_count',
  },
  'nightly.ab_stock_sync': {
    title: 'A/B test copies stock', short: 'A/B copies stock',
    does: 'Runs after the other tasks: copies each original’s per-size stock onto its hidden A/B test copy (the -2 product), so B never sells what A does not have.',
    writes: 'inventory (available) on ab-hide products',
  },
}

const ORDER = Object.keys(TASK_META)
const rank = (key: string) => { const i = ORDER.indexOf(key); return i === -1 ? ORDER.length : i }

/** Known order first, unknown keys after (alphabetical). */
export function sortByTask<T>(items: T[], key: (t: T) => string): T[] {
  return [...items].sort((a, b) => rank(key(a)) - rank(key(b)) || key(a).localeCompare(key(b)))
}

export function taskMeta(key: string, jobTitle?: string | null): TaskMeta {
  const known = TASK_META[key]
  if (known) return known
  const name = jobTitle?.trim() || key.replace(/^nightly\./, '').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
  return { title: name, short: name, does: 'Runs inside the nightly job with the other tasks.', writes: 'see its task route' }
}

// ── Runs ─────────────────────────────────────────────────────────────────────────────────────

export type RunState = 'ok' | 'bad' | 'cut' | 'run'
type RunTimes = Pick<JobRunRow, 'status' | 'started_at' | 'finished_at'>

/** ok / failed / cut off (still 'running' past the 300 s limit: the function was killed) / running. */
export function runState(r: RunTimes, now: number): RunState {
  if (r.status === 'ok') return 'ok'
  if (r.status === 'running') return now - Date.parse(r.started_at) > LIMIT_S * 1000 ? 'cut' : 'run'
  return 'bad'
}

export function runSeconds(r: RunTimes, now: number): number {
  const end = r.finished_at ? Date.parse(r.finished_at) : Math.min(now, Date.parse(r.started_at) + LIMIT_S * 1000)
  return Math.max(0, Math.round((end - Date.parse(r.started_at)) / 1000))
}

/** One square per task run of an umbrella run, in task order. */
export function squares(children: JobRunRow[], now: number): { key: string; state: RunState }[] {
  return sortByTask(children, c => c.job_key).map(c => ({ key: c.job_key, state: runState(c, now) }))
}

/** "4 OK, 1 cut off" — the squares' accessible name. */
export function squaresLabel(states: RunState[]): string {
  const words: [RunState, string][] = [['ok', 'OK'], ['bad', 'failed'], ['cut', 'cut off'], ['run', 'running']]
  return words.map(([st, w]) => [states.filter(x => x === st).length, w] as const).filter(([k]) => k).map(([k, w]) => `${k} ${w}`).join(', ') || 'no tasks recorded'
}

/** The time span whose change_events belong to a run: start → finish (or the 300 s limit) + 60 s,
 *  because routes record their change after answering. */
export function runWindow(r: Pick<JobRunRow, 'started_at' | 'finished_at'>): { from: string; to: string } {
  const end = r.finished_at ? Date.parse(r.finished_at) : Date.parse(r.started_at) + LIMIT_S * 1000
  return { from: r.started_at, to: new Date(end + 60_000).toISOString() }
}

export type Tone = 'ok' | 'bad' | 'warn' | 'run'
export const STATE_TONE: Record<RunState, Tone> = { ok: 'ok', bad: 'bad', cut: 'warn', run: 'run' }
export const STATE_WORD: Record<RunState, string> = { ok: 'OK', bad: 'Failed', cut: 'Cut off', run: 'Running' }

/** The umbrella run's pill: "OK · 228 s", "2 failed · 31 s", "Timed out · 300 s", "Running · 40 s". */
export function runPill(run: RunTimes, children: JobRunRow[], now: number): { tone: Tone; text: string } {
  const s = runSeconds(run, now)
  const state = runState(run, now)
  if (state === 'cut') return { tone: 'warn', text: `Timed out · ${s} s` }
  if (state === 'run') return { tone: 'run', text: `Running · ${s} s` }
  if (state === 'ok') return { tone: 'ok', text: `OK · ${s} s` }
  const failed = children.filter(c => runState(c, now) !== 'ok').length
  const all = children.length
  return { tone: 'bad', text: `${failed && failed < all ? `${failed} failed` : 'Failed'} · ${s} s` }
}

/** The Run history line: the first failure's reason, or what an OK run wrote. */
export function historyLine(run: JobRunRow, children: JobRunRow[], now: number, counts?: { changes: number; themeFiles: number } | null): string {
  const sorted = sortByTask(children, c => c.job_key)
  const failed = sorted.find(c => runState(c, now) === 'bad')
  if (failed) return `${taskMeta(failed.job_key).short}: ${String(failed.error ?? 'failed').replace(/\s+/g, ' ').slice(0, 140)}`
  const cut = sorted.filter(c => runState(c, now) === 'cut')
  if (cut.length) return `${cut.map(c => taskMeta(c.job_key).short).join(', ')} ran past the ${LIMIT_S} s limit`
  const state = runState(run, now)
  if (state === 'run') return 'Running now'
  if (state === 'cut') return `Stopped at the ${LIMIT_S} s limit`
  if (state === 'bad') return String(run.error ?? 'Failed').slice(0, 140)
  return [`All ${children.length} tasks OK`, counts && plural(counts.themeFiles, 'theme file'), counts && plural(counts.changes, 'change-log row')].filter(Boolean).join(' · ')
}

export const TRIGGER_LABEL: Record<string, string> = { cron: 'Scheduled', manual: 'Run button', retry: 'Retry' }

// ── Task summaries → one line ────────────────────────────────────────────────────────────────

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {})
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const n = (v: number) => v.toLocaleString('en-IN')
const plural = (k: number, w: string) => `${n(k)} ${w}${k === 1 ? '' : 's'}`

/** One plain line from a task's job_runs.summary (the task route's own JSON answer). */
export function taskLine(key: string, summary: unknown, state: RunState, error?: string | null): string {
  if (state === 'cut') return `Cut off at ${LIMIT_S} s — no result recorded`
  if (state === 'run') return 'Running now'
  const s = obj(summary)
  if (state === 'bad') return String(error ?? s.error ?? 'Failed').replace(/\s+/g, ' ').slice(0, 160)
  switch (key) {
    case 'nightly.size_charts': {
      const u = num(s.productsUpdated)
      return u === null ? 'Done' : u ? `${plural(u, 'product')} changed` : '0 products changed (all already right)'
    }
    case 'nightly.most_loved_tabs': {
      const c = obj(s.counts), top = num(obj(c.top).total), best = num(obj(c.best).total)
      return top === null || best === null ? 'Published' : `Top ${n(top)} · Best ${n(best)} published`
    }
    case 'nightly.discover_map': {
      const c = obj(s.counts), men = num(c.men), women = num(c.women)
      return men === null || women === null ? 'Published' : `Men ${n(men)} · Women ${n(women)} published`
    }
    case 'nightly.loox_reviews': {
      const p = num(s.products), w = num(s.withReviews), m = num(s.metafieldsWritten)
      return p === null ? 'Done' : [`${n(p)} checked`, w !== null && `${n(w)} with reviews`, m !== null && plural(m, 'metafield')].filter(Boolean).join(' · ')
    }
    case 'nightly.subpages': {
      const diffs = arr(s.diffs), written = arr(s.written)
      if (!diffs.length) return 'Done'
      const same = diffs.map(obj).filter(d => !written.includes(obj(d.page).source)).map(d => String(obj(d.page).title ?? '').replace(/^shop all\s+/i, ''))
      return `${written.length} of ${plural(diffs.length, 'page')} rewritten${same.length && same.length <= 2 ? ` · ${same.join(', ')} unchanged` : ''}`
    }
    case 'nightly.broken_inventory': {
      const b = num(s.broken)
      return b === null ? 'Done' : `${plural(b, 'product')} broken · +${arr(s.added).length} / −${arr(s.removed).length}${s.reordered ? ' · re-sorted' : ''}`
    }
    case 'nightly.sagun_gift_cards': {
      const issued = arr(s.issued).length, revoked = arr(s.revoked).length
      if (!Array.isArray(s.issued)) return 'Done'
      const skipped = Object.entries(obj(s.skipped)).map(([k, v]) => `${k.replace(/-/g, ' ')} ${arr(v).length}`).join(', ')
      const used = arr(s.usedBeforeRefund).length, claimed = arr(s.alreadyClaimed).length, held = arr(s.held).length
      const synced = num(obj(s.sync).cards), status = String(obj(s.program).status ?? 'live')
      return [`Issued ${n(issued)}`, `revoked ${n(revoked)}`, held && `${n(held)} held (program ${status})`, used && `${n(used)} used before refund`, claimed && `${n(claimed)} already claimed`, skipped && `skipped: ${skipped}`, synced !== null && `${n(synced)} cards synced`].filter(Boolean).join(' · ')
    }
    case 'nightly.gift_card_customers': {
      if (typeof s.skipped === 'string') return s.skipped
      const o = num(s.orders), c = num(s.customers), a = num(s.added)
      if (o === null) return 'Done'
      return [`${n(o)} orders`, `${n(c ?? 0)} customers updated`, a && `${n(a)} new over ₹5,000`, s.done === false && 'continues tomorrow'].filter(Boolean).join(' · ')
    }
    case 'nightly.wallet_sync': {
      if (typeof s.skipped === 'string') return s.skipped
      const sy = num(s.synced), r = num(s.retried), left = num(s.left)
      if (sy === null) return 'Done'
      return [`${plural(sy, 'customer')} synced`, r && `${n(r)} sent again`, left && `${n(left)} left for tomorrow`].filter(Boolean).join(' · ')
    }
    case 'nightly.dhv2_snapshots': {
      const pages = arr(s.pages).map(obj)
      if (!pages.length) return 'Done'
      return pages.map(p => `${String(p.title ?? 'Page').replace(/\s*\(.*\)$/, '')}: ${plural(Object.values(obj(p.counts)).reduce<number>((k, v) => k + (num(v) ?? 0), 0), 'card')}`).join(' · ') + ' published'
    }
    case 'nightly.ab_stock_sync':
    case 'nightly.ab-stock-sync': {   // old key (renamed 2026-10-07); its jobs row goes in phase 2
      const c = num(s.copies), u = num(s.updated)
      return c === null ? 'Done' : `${n(c)} A/B ${c === 1 ? 'copy' : 'copies'} · ${plural(u ?? 0, 'size')} updated`
    }
  }
  return 'Done'
}

/** Loox rotation: where this cycle stands (nextOffset of activeProducts) and nights per full pass. */
export function looxCoverage(summary: unknown): { pct: number; label: string } | null {
  const s = obj(summary)
  const done = num(s.nextOffset), all = num(s.activeProducts), per = num(s.products)
  if (done === null || !all) return null
  const nights = per ? Math.ceil(all / per) : null
  return {
    pct: Math.min(100, Math.round((done / all) * 1000) / 10),
    label: `${n(done)} of ${n(all)} active products this cycle${nights ? ` · full refresh about every ${plural(nights, 'night')}` : ''}`,
  }
}

// ── Times (IST) ──────────────────────────────────────────────────────────────────────────────

const IST = 'Asia/Kolkata'

/** "06 Oct 12:39" in IST, 24-hour. */
export function istStamp(iso: string): string {
  const d = new Date(iso)
  const day = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: IST })
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: IST })
  return `${day} ${time}`
}

/** "07 Oct, 02:00 IST" — the next 20:30 UTC run. */
export function nextRunIST(now: Date): string {
  const [day, time] = istStamp(nextRun(now).toISOString()).split(/ (?=\d\d:)/)
  return `${day}, ${time} IST`
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export const numberWord = (k: number) => WORDS[k] ?? String(k)

// ── What changed (summary.diffs of the sub-pages and page-snapshot tasks) ───────────────────

/** `was` = the colour this card showed before (a page-snapshot card that changed colour, not place). */
export interface MoveView { key: string; img: string; colour: string; style: string; from: number; to: number; up: boolean; was?: string }
export interface GroupView { who: string; sub: string; moves: MoveView[] }
export interface PageView { title: string; tag: string; tone: 'warn' | 'bad'; count: string; groups: GroupView[]; removed: string[] }
export interface ChangedView { moved: number; pages: PageView[]; left: number; same: string[] }

const WHO: Record<string, string> = { women: 'Women', men: 'Men' }

/** One block per page from every summary given, in order; null when none carries diffs (failed run,
 *  cut off, or an older run). Sub-page diffs (PageDiff) group by gender, page-snapshot diffs
 *  (SnapDiff) by tab — `gender` is then the tab's label. */
export function whatChanged(...summaries: unknown[]): ChangedView | null {
  const diffs = summaries.flatMap(s => arr(obj(s).diffs)) as (PageDiff | SnapDiff)[]
  if (!diffs.length) return null
  const pages: PageView[] = []
  const same: string[] = []
  let moved = 0, left = 0
  for (const d of diffs) {
    const genders = arr(d.genders) as { gender: string; count: number; reordered: boolean; subline: string; moves: (ColourMove & { was?: string })[] }[]
    const moves = genders.reduce((k, g) => k + arr(g.moves).length, 0)
    const reordered = genders.some(g => g.reordered)
    const removed = arr(d.removed).map(String), added = arr(d.added).length
    const title = String(d.page?.title ?? 'Page'), unit = ('unit' in d && d.unit) || 'colour'
    moved += moves
    left += removed.length
    if (!d.error && !moves && !reordered && !removed.length && !added) {
      same.push(`${title} · ${plural(num(d.afterCount) ?? 0, unit)} checked`)
      continue
    }
    const tag = d.error ? 'Not published'
      : [reordered && 'Styles reorder', moves && `${plural(moves, unit)} moved`].filter(Boolean).join(' + ')
        || [removed.length && `${n(removed.length)} left`, added && `${n(added)} new`].filter(Boolean).join(' · ')
    pages.push({
      title, tag,
      tone: d.error ? 'bad' : 'warn',
      count: d.beforeCount === d.afterCount ? plural(d.afterCount, unit) : `${n(d.beforeCount)} → ${plural(d.afterCount, unit)}`,
      groups: d.error ? [{ who: 'Refused', sub: d.error, moves: [] }] : genders.filter(g => g.count || arr(g.moves).length).map(g => ({
        who: WHO[g.gender] ?? g.gender,
        sub: g.subline,
        moves: (arr(g.moves) as (ColourMove & { was?: string })[]).map(m => ({
          key: `${m.id}:${m.style}`, img: cdnImg(m.img, 52, 2.5), colour: m.colour, style: m.style, from: m.from, to: m.to, up: m.to < m.from,
          ...(m.was ? { was: m.was } : {}),
        })),
      })),
      removed,
    })
  }
  return { moved, pages, left, same }
}
