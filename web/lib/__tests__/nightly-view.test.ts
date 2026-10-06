import {
  historyLine, istStamp, looxCoverage, nextRunIST, runPill, runSeconds, runState, runWindow, sortByTask, squares, squaresLabel,
  taskLine, taskMeta, whatChanged,
} from '../nightly-view'
import type { JobRunRow } from '../lister-db'

const T0 = '2026-10-06T07:09:00.000Z' // 12:39 IST
const at = (s: number) => new Date(Date.parse(T0) + s * 1000).toISOString()
const row = (job_key: string, status: JobRunRow['status'], secs: number | null, extra: Partial<JobRunRow> = {}): JobRunRow => ({
  id: job_key, job_key, trigger: 'manual', status, started_at: T0, finished_at: secs === null ? null : at(secs), error: null, parent_run_id: 'p', ...extra,
})
const NOW = Date.parse(T0) + 3600_000

describe('task order and names', () => {
  it('orders known tasks first, unknown keys last', () => {
    const keys = ['nightly.zeta', 'nightly.subpages', 'nightly.size_charts', 'nightly.broken_inventory', 'nightly.loox_reviews']
    expect(sortByTask(keys, k => k)).toEqual(['nightly.size_charts', 'nightly.loox_reviews', 'nightly.subpages', 'nightly.broken_inventory', 'nightly.zeta'])
  })
  it('falls back to the jobs title, then the key, for unknown tasks', () => {
    expect(taskMeta('nightly.new_thing', 'New thing job').title).toBe('New thing job')
    expect(taskMeta('nightly.new_thing').short).toBe('New thing')
  })
})

describe('run → state, seconds, squares', () => {
  it('reads a run still "running" past 300 s as cut off, capped at 300 s', () => {
    const r = row('nightly.loox_reviews', 'running', null)
    expect(runState(r, NOW)).toBe('cut')
    expect(runSeconds(r, NOW)).toBe(300)
    expect(runState(r, Date.parse(T0) + 40_000)).toBe('run')
  })
  it('one square per child in task order', () => {
    const kids = [row('nightly.subpages', 'ok', 30), row('nightly.loox_reviews', 'running', null), row('nightly.size_charts', 'failed', 1)]
    const sq = squares(kids, NOW)
    expect(sq).toEqual([
      { key: 'nightly.size_charts', state: 'bad' }, { key: 'nightly.loox_reviews', state: 'cut' }, { key: 'nightly.subpages', state: 'ok' },
    ])
    expect(squaresLabel(sq.map(s => s.state))).toBe('1 OK, 1 failed, 1 cut off')
  })
  it('umbrella pill: OK, n failed, timed out', () => {
    const kids = [row('nightly.size_charts', 'ok', 30), row('nightly.subpages', 'failed', 2)]
    expect(runPill(row('nightly', 'ok', 228), kids, NOW)).toEqual({ tone: 'ok', text: 'OK · 228 s' })
    expect(runPill(row('nightly', 'failed', 31), kids, NOW)).toEqual({ tone: 'bad', text: '1 failed · 31 s' })
    expect(runPill(row('nightly', 'running', null), kids, NOW)).toEqual({ tone: 'warn', text: 'Timed out · 300 s' })
  })
  it('history line: first failure, cut-off tasks, or what an OK run wrote', () => {
    const fail = [row('nightly.subpages', 'failed', 1, { error: 'HTTP 401:\n  blocked' }), row('nightly.size_charts', 'failed', 1, { error: 'x' })]
    expect(historyLine(row('nightly', 'failed', 1), fail, NOW)).toBe('Size charts: x')
    expect(historyLine(row('nightly', 'running', null), [row('nightly.loox_reviews', 'running', null)], NOW)).toBe('Loox reviews ran past the 300 s limit')
    expect(historyLine(row('nightly', 'ok', 228), [row('nightly.size_charts', 'ok', 30)], NOW, { changes: 11, themeFiles: 8 }))
      .toBe('All 1 tasks OK · 8 theme files · 11 change-log rows')
  })
  it('run window ends 60 s after finish (or after the limit)', () => {
    expect(runWindow(row('nightly', 'ok', 228))).toEqual({ from: T0, to: at(288) })
    expect(runWindow(row('nightly', 'running', null)).to).toBe(at(360))
  })
})

describe('summary → card line', () => {
  it('reads each known task summary', () => {
    expect(taskLine('nightly.size_charts', { productsUpdated: 0 }, 'ok')).toBe('0 products changed (all already right)')
    expect(taskLine('nightly.size_charts', { productsUpdated: 540 }, 'ok')).toBe('540 products changed')
    expect(taskLine('nightly.most_loved_tabs', { counts: { top: { total: 49 }, best: { total: 85 } } }, 'ok')).toBe('Top 49 · Best 85 published')
    expect(taskLine('nightly.discover_map', { counts: { men: 27, women: 47 } }, 'ok')).toBe('Men 27 · Women 47 published')
    expect(taskLine('nightly.loox_reviews', { products: 189, withReviews: 153, metafieldsWritten: 306 }, 'ok')).toBe('189 checked · 153 with reviews · 306 metafields')
    const diffs = ['bottoms', 'tops', 'jackets'].map(h => ({ page: { source: `shop-all-${h}`, title: `Shop All ${h[0].toUpperCase()}${h.slice(1)}` } }))
    expect(taskLine('nightly.subpages', { diffs, written: ['shop-all-bottoms', 'shop-all-tops'] }, 'ok')).toBe('2 of 3 pages rewritten · Jackets unchanged')
    expect(taskLine('nightly.broken_inventory', { broken: 42, added: ['a', 'b'], removed: ['c'], reordered: true }, 'ok')).toBe('42 products broken · +2 / −1 · re-sorted')
  })
  it('failures show the error; unknown tasks a generic word', () => {
    expect(taskLine('nightly.discover_map', { error: 'Empty catalogue' }, 'bad')).toBe('Empty catalogue')
    expect(taskLine('nightly.discover_map', {}, 'bad', 'HTTP 500:  boom')).toBe('HTTP 500: boom')
    expect(taskLine('nightly.whatever', { x: 1 }, 'ok')).toBe('Done')
    expect(taskLine('nightly.loox_reviews', null, 'cut')).toBe('Cut off at 300 s — no result recorded')
  })
  it('Loox coverage bar from nextOffset / activeProducts', () => {
    expect(looxCoverage({ nextOffset: 189, activeProducts: 667, products: 189 })).toEqual({ pct: 28.3, label: '189 of 667 active products this cycle · full refresh about every 4 nights' })
    expect(looxCoverage({})).toBeNull()
  })
})

describe('IST times', () => {
  it('stamps in IST, 24-hour', () => {
    expect(istStamp(T0)).toBe('06 Oct 12:39')
  })
  it('next run = next 20:30 UTC, shown as 02:00 IST the next day', () => {
    expect(nextRunIST(new Date(T0))).toBe('07 Oct, 02:00 IST')
    expect(nextRunIST(new Date('2026-10-06T21:00:00Z'))).toBe('08 Oct, 02:00 IST')
  })
})

describe('sub-page diffs → What changed view', () => {
  const g = (gender: 'women' | 'men', moves: { colour: string; from: number; to: number }[], extra = {}) => ({
    gender, count: 26, reordered: false, subline: `${gender} subline`, headline: '', categories: [], before: [], after: [], changes: [],
    moves: moves.map((m, i) => ({ id: `${gender}${i}`, img: 'https://cdn.shopify.com/x.webp?v=1', style: 'Cotton Straight Pant', ...m })), ...extra,
  })
  const page = (title: string, genders: ReturnType<typeof g>[], extra = {}) => ({
    page: { title, source: title }, beforeT: 1, beforeCount: 69, afterCount: 69, added: [], removed: [], genders, changed: true, tonight: '', ...extra,
  })
  it('builds moves, removed products and the unchanged list', () => {
    const v = whatChanged({
      diffs: [
        page('Shop All Bottoms', [g('women', [{ colour: 'Black', from: 2, to: 1 }, { colour: 'Khakhi', from: 1, to: 2 }]), g('men', [])]),
        page('Shop All Tops', [g('women', [], { reordered: true })], { afterCount: 67, removed: ['Women Black V-Neck Sleeveless Top'] }),
        page('Shop All Shirts', [g('women', []), g('men', [])], { afterCount: 94 }),
      ],
    })!
    expect(v.moved).toBe(2)
    expect(v.left).toBe(1)
    expect(v.same).toEqual(['Shop All Shirts · 94 colours checked'])
    expect(v.pages.map(p => [p.title, p.tag, p.count])).toEqual([
      ['Shop All Bottoms', '2 colours moved', '69 colours'],
      ['Shop All Tops', 'Styles reorder', '69 → 67 colours'],
    ])
    const women = v.pages[0].groups[0]
    expect(women.who).toBe('Women')
    expect(women.moves[0]).toEqual(expect.objectContaining({ colour: 'Black', from: 2, to: 1, up: true, img: 'https://cdn.shopify.com/x.webp?v=1&width=130' }))
    expect(women.moves[1].up).toBe(false)
    expect(v.pages[1].removed).toEqual(['Women Black V-Neck Sleeveless Top'])
  })
  it('a refused page shows its reason; no diffs → null', () => {
    const v = whatChanged({ diffs: [page('Shop All Kurtas', [], { error: 'more than half would disappear' })] })!
    expect(v.pages[0]).toEqual(expect.objectContaining({ tag: 'Not published', tone: 'bad' }))
    expect(v.pages[0].groups[0].sub).toBe('more than half would disappear')
    expect(whatChanged({ error: 'boom' })).toBeNull()
    expect(whatChanged(null)).toBeNull()
  })
})
