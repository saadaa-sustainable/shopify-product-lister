import { planFrom as plan0, median, type Product } from '../stock-price-drop'
import { parseOosDoh } from '../oos-sheet'

/** days of stock from the production sheet; 120 for every code unless a test says otherwise */
const sheet = (days: Record<string, number> = {}) => ({ get: (c: string) => days[c] ?? 120 }) as unknown as ReadonlyMap<string, number>
const planFrom = (ps: Product[], days?: Record<string, number>) => plan0(ps, sheet(days))

const P = (id: string, code: string, qty: number[], price = 999, extra: Partial<Product> = {}): Product => ({
  id: `gid://shopify/Product/${id}`, title: `Women ${id} Cotton Pant`, handle: `p-${id}`, tags: [code], productType: 'Women Cotton Pant',
  onlineStoreUrl: `https://saadaa.in/products/p-${id}`,
  variants: { nodes: qty.map((q, i) => ({ id: `gid://shopify/ProductVariant/${id}${i}`, price: String(price), inventoryQuantity: q })) },
  base: null, pre: null, ...extra,
})

describe('stock price drop planner', () => {
  it('median', () => {
    expect(median([1, 5, 3])).toBe(3)
    expect(median([1, 2, 3, 4])).toBe(2.5)
  })

  it('cuts only the top 2 clearly overstocked colours of a 3+ colour style', () => {
    const plan = planFrom([P('a', 'SDCP', [100, 100]), P('b', 'SDCP', [60, 60]), P('c', 'SDCP', [20, 20]), P('d', 'SDCP', [10, 10]), P('e', 'SDCP', [15, 15])])
    // units 200, 120, 40, 20, 30 -> median 40; 200 and 120 are >= 60 (1.5x) -> both cut
    expect(plan.rows.filter(r => r.action === 'cut').map(r => r.productId)).toEqual(['gid://shopify/Product/a', 'gid://shopify/Product/b'])
    expect(plan.rows.find(r => r.productId.endsWith('/a'))!.changes.every(c => c.to === 899)).toBe(true)
  })

  it('no cut when stock is even, or fewer than 3 colours', () => {
    expect(planFrom([P('a', 'SDXX', [30]), P('b', 'SDXX', [30]), P('c', 'SDXX', [31])]).cut).toBe(0)
    expect(planFrom([P('a', 'SDYY', [500]), P('b', 'SDYY', [1])]).cut).toBe(0)
  })

  it('restores a cut colour that left the top 2, keeps one still on top, flags hand edits', () => {
    const cut = (id: string, qty: number[], now: number) => P(id, 'SDZZ', qty, now, { base: { value: JSON.stringify(Object.fromEntries(qty.map((_, i) => [`gid://shopify/ProductVariant/${id}${i}`, 999]))) } })
    const plan = planFrom([cut('a', [200], 899), cut('b', [10], 899), P('c', 'SDZZ', [20]), P('d', 'SDZZ', [15]), cut('e', [12], 950)])
    const by = (id: string) => plan.rows.find(r => r.productId.endsWith('/' + id))!
    expect(by('a').action).toBe('keep')
    expect(by('b').action).toBe('restore')
    expect(by('b').changes[0]).toEqual({ id: 'gid://shopify/ProductVariant/b0', from: 899, to: 999 })
    expect(by('e').action).toBe('hand-edited')
  })

  it('skips combos, A/B copies, pre-launch and products off the store', () => {
    const plan = planFrom([
      P('a', 'SDQQ', [300], 999, { title: 'Pick Any 2 Cotton Pant' }),
      P('b', 'SDQQ', [300], 999, { handle: 'p-b-2' }),
      P('c', 'SDQQ', [300], 999, { pre: { value: '799' } }),
      P('d', 'SDQQ', [300], 999, { onlineStoreUrl: null }),
    ])
    expect(plan.checked).toBe(0)
    // control: the same product without the skip reasons is checked
    expect(planFrom([P('z', 'SDQQ', [300])]).checked).toBe(1)
  })
})

describe('stock price drop history', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { backfillHistory, withEvent, HISTORY_CAP } = require('../stock-price-drop-job') as typeof import('../stock-price-drop-job')
  const plan = { builtAt: '2026-12-16T01:21:00.000Z', styles: 91, checked: 711, cut: 112, restore: 0, keep: 0, flagged: 0, rows: [] }
  it('old saved state (no history) gets its plan and last apply as first events, newest first', () => {
    const h = backfillHistory(plan, { at: '2026-12-16T02:00:00.000Z', by: 'Website Team', ok: 1, failed: 0, results: [{ productId: 'p1', code: 'SDCP', title: 'Grey Pant', action: 'cut', ok: true, from: 999, to: 899 }] })
    expect(h.map(e => e.kind)).toEqual(['apply', 'plan'])
    expect(h[0].kind === 'apply' && h[0].rows[0]).toMatchObject({ code: 'SDCP', from: 999, to: 899, ok: true })
  })
  it('no plan and no apply → empty history', () => { expect(backfillHistory()).toEqual([]) })
  it('new events go first and the list is capped', () => {
    let h = backfillHistory(plan)
    for (let i = 0; i < HISTORY_CAP + 5; i++) h = withEvent(h, { kind: 'mode', at: `2026-12-17T00:00:${String(i % 60).padStart(2, '0')}.000Z`, by: 'x', mode: 'auto' })
    expect(h).toHaveLength(HISTORY_CAP)
    expect(h[0].kind).toBe('mode')
  })
})

describe('stock price drop: 3-condition match and clearance report', () => {
  const fam = (over: Partial<Record<string, Partial<Product> & { qty?: number[] }>> = {}) =>
    ['a', 'b', 'c', 'd', 'e'].map((id, i) => P(id, 'SDCP', over[id]?.qty ?? [[100, 100], [60, 60], [20, 20], [10, 10], [15, 15]][i], 999, { sold90: 10, ...over[id] }))
  const cuts = (ps: Product[]) => planFrom(ps).rows.filter(r => r.action === 'cut').map(r => r.productId.split('/').pop())

  it('control: high stock, every size in stock, sales at the style median -> both top colours cut', () => {
    expect(cuts(fam())).toEqual(['a', 'b'])
  })
  it('a size out of stock (in-stock rate under 100%) is not cut', () => {
    expect(cuts(fam({ a: { qty: [200, 0] } }))).toEqual(['b'])
  })
  it('a colour selling above the style median in 90 days is not cut', () => {
    expect(cuts(fam({ a: { sold90: 500 } }))).toEqual(['b'])
  })
  it('report has one row per colour with rates, sales, flags, top 2 and the colour-wise code from the SKU', () => {
    const ps = fam({ a: { sold90: 500 } })
    ps[1].variants.nodes[0].sku = 'SDCPWH_S'
    const plan = planFrom(ps)
    expect(plan.report).toHaveLength(5)
    const b = plan.report!.find(r => r.productId.endsWith('/b'))!
    expect(b).toMatchObject({ variantCode: 'SDCPWH', units: 120, sizes: 2, sizesInStock: 2, inStockRate: 100, sold90: 10, highStock: true, fullSizes: true, lowSales: true, match: true, top2: true, action: 'cut', coverDays: 1080 })
    const a = plan.report!.find(r => r.productId.endsWith('/a'))!
    expect(a).toMatchObject({ highStock: true, fullSizes: true, lowSales: false, match: false, top2: false, action: 'none' })
    expect(plan.matched).toBe(1)
  })
})

describe('stock clearance Excel', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { reportValues, reportWorkbook, REPORT_COLUMNS } = require('../stock-price-drop-report') as typeof import('../stock-price-drop-report')
  const row = { code: 'SDCP', variantCode: 'SDCPWH', productId: 'gid://shopify/Product/1', title: 'Women White Cotton Pant', handle: 'white-pant', colours: 12,
    units: 1815, sizes: 8, sizesInStock: 8, inStockRate: 100, sold90: 40, medianUnits: 700, medianSold90: 120, coverDays: 4084,
    highStock: true, fullSizes: true, lowSales: true, match: true, top2: true, action: 'cut' as const, price: 999 }
  it('one value per column, rate as a fraction for the % format', () => {
    const v = reportValues(row)
    expect(v).toHaveLength(REPORT_COLUMNS.length)
    expect(v.slice(0, 7)).toEqual(['SDCP', 'SDCPWH', 'Women White Cotton Pant', 1, '8/8', 1815, 40])
    expect(v[14]).toBe('TOP 2')
    expect(reportValues({ ...row, coverDays: null, top2: false })[9]).toBe('No sales')
  })
  it('builds a workbook file', async () => {
    const file = await reportWorkbook([row, { ...row, variantCode: 'SDCPGY', top2: false, match: false, lowSales: false }], '2026-12-16T10:00:00.000Z')
    expect(file.subarray(0, 2).toString()).toBe('PK')   // xlsx = zip
    expect(file.length).toBeGreaterThan(3000)
  })
})

describe('stock price drop: minimum price ₹599', () => {
  const style = (price: number, extra: Partial<Product> = {}) => [P('a', 'SDCP', [100, 100], price, extra), P('b', 'SDCP', [60, 60], price), P('c', 'SDCP', [20, 20], price), P('d', 'SDCP', [10, 10], price), P('e', 'SDCP', [15, 15], price)]
  it('control: a ₹599 style is planned', () => {
    expect(planFrom(style(599)).rows.filter(r => r.action === 'cut')).toHaveLength(2)
  })
  it('a style priced under ₹599 is left out of the plan and the report', () => {
    const plan = planFrom(style(598))
    expect(plan.rows).toHaveLength(0)
    expect(plan.report).toHaveLength(0)
    expect(plan.styles).toBe(0)
  })
  it('a ₹599 colour already cut to ₹499 stays in (judged on its saved price), so it can still be restored', () => {
    const ps = style(599)
    ps[0] = P('a', 'SDCP', [1, 1], 499, { base: { value: JSON.stringify({ 'gid://shopify/ProductVariant/a0': 599, 'gid://shopify/ProductVariant/a1': 599 }) } })
    const a = planFrom(ps).rows.find(r => r.productId.endsWith('/a'))!
    expect(a.action).toBe('restore')
    expect(a.to).toBe(599)
  })
})

describe('stock price drop: owner rules of 23 Dec 2026', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { cutPrice } = require('../stock-price-drop') as typeof import('../stock-price-drop')
  const style = (price: number, sold: number[] = [1, 1, 1, 1, 1], extra: Partial<Product> = {}) =>
    [[100, 100], [60, 60], [20, 20], [10, 10], [15, 15]].map((q, i) => P('abcde'[i], 'SDCP', q, price, { sold90: sold[i], ...extra }))   // 410 units
  const cuts = (ps: Product[], days?: Record<string, number>) => planFrom(ps, days).rows.filter(r => r.action === 'cut')
  const base = (id: string, full: number) => ({ value: JSON.stringify({ [`gid://shopify/ProductVariant/${id}0`]: full, [`gid://shopify/ProductVariant/${id}1`]: full }) })

  it('3-digit prices: ₹1,199 and ₹1,099 go to ₹999, everything else is ₹100 off', () => {
    expect([1199, 1100, 1099, 999, 899, 1200, 1299, 1999].map(cutPrice)).toEqual([999, 999, 999, 899, 799, 1100, 1199, 1899])
    const r = cuts(style(1199))
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ from: 1199, to: 999, off: 200 })
    expect(r[0].changes.every(c => c.to === 999)).toBe(true)
  })

  it('days of stock is the production sheet figure: 49 = no cut, 50 = cut, our own stock and sales play no part', () => {
    const ps = style(999, [0, 0, 900, 900, 900])   // our own sum would say 13 days
    expect(cuts(ps, { SDCP: 50 })).toHaveLength(2)
    const plan = planFrom(ps, { SDCP: 49 })
    expect(plan.cut).toBe(0)
    expect(plan.leftOut!.map(l => [l.productId.split('/').pop(), l.reason])).toEqual([['a', 'Style has 49 days of stock (under 50)'], ['b', 'Style has 49 days of stock (under 50)']])
    expect(plan.report!.every(r => !r.match && !r.top2 && r.styleDoh === 49)).toBe(true)
    expect(plan.doh).toEqual({ SDCP: 49 })
  })

  it('a style with no figure in the sheet gets no cut and says why', () => {
    const plan = plan0(style(999), new Map())
    expect(plan.cut).toBe(0)
    expect(plan.leftOut!.map(l => l.reason)).toEqual(Array(2).fill('No days of stock in the production sheet'))
    expect(plan.doh).toEqual({ SDCP: null })
  })

  it('pure linen is left out by title or type; airy, flowy and blended linen are not', () => {
    expect(cuts(style(1999, undefined, { title: 'Women Black Pure Linen Halter Neck Top' }))).toHaveLength(0)
    expect(cuts(style(1999, undefined, { title: 'Men Black 100% Full Sleeve Linen Shirt' }))).toHaveLength(0)
    expect(cuts(style(1999, undefined, { productType: 'Women Pure Linen Shirt' }))).toHaveLength(0)
    for (const title of ['Women Black Airy Linen Shirt', 'Men Flowy Linen Long Kurta', 'Women Linen Blend Wide Leg Pant']) expect(cuts(style(1199, undefined, { title }))).toHaveLength(2)
  })

  it('above ₹2,000 is left out, ₹2,000 itself is not', () => {
    expect(cuts(style(2000))).toHaveLength(2)
    const plan = planFrom(style(2001))
    expect(plan.cut).toBe(0)
    expect(plan.leftOut!.map(l => l.reason)).toEqual(['Above ₹2,000', 'Above ₹2,000'])
  })

  it('a colour already cut goes back to full price when a rule starts to apply', () => {
    const ps = style(999)
    ps[0] = P('a', 'SDCP', [100, 100], 899, { sold90: 0, base: base('a', 999) })
    expect(planFrom(ps, { SDCP: 34 }).rows.find(r => r.productId.endsWith('/a'))).toMatchObject({ action: 'restore', from: 899, to: 999 })
  })

  it('a ₹1,199 colour cut to ₹1,099 under the old rule moves to ₹999, keeps its saved price, and is not taken for a hand edit', () => {
    const ps = style(1199)
    ps[0] = P('a', 'SDCP', [100, 100], 1099, { sold90: 1, base: base('a', 1199) })
    const a = planFrom(ps).rows.find(r => r.productId.endsWith('/a'))!
    expect(a).toMatchObject({ action: 'cut', from: 1099, to: 999, off: 200 })
    expect(Object.values(a.base)).toEqual([1199, 1199])
    ps[0] = P('a', 'SDCP', [100, 100], 999, { sold90: 1, base: base('a', 1199) })
    expect(planFrom(ps).rows.find(r => r.productId.endsWith('/a'))!.action).toBe('keep')
  })
})

describe('stock price drop: one stock on several products counts as one colour (owner, 23 Dec 2026)', () => {
  const item = (id: string, tag: string, sku: string, qty: number[], sold90: number, extra: Partial<Product> = {}) => {
    const p = P(id, tag, qty, 1699, { sold90, title: `Unisex ${id} Hoodie`, ...extra }); p.variants.nodes.forEach((v, i) => { v.sku = `${sku}_${i}` }); return p
  }
  const last = (r: { productId: string }) => r.productId.split('/').pop()
  // 5 colours, each on Men, Women and Unisex products with the same stock
  const hoodies = (sold: Record<string, number[]> = {}) => Object.entries({ WH: 300, RT: 200, BL: 60, GY: 50, NB: 40 }).flatMap(([c, q]) =>
    ['m', 'w', 'u'].map((g, i) => item(`${g}${c}`, 'SUPFH', `SUPFH${c}`, [q / 2, q / 2], sold[c]?.[i] ?? 2)))

  it('top 2 are two different colours, and all 3 products of each get the same price', () => {
    const plan = planFrom(hoodies())
    expect(plan.rows.filter(r => r.action === 'cut').map(last).sort()).toEqual(['mRT', 'mWH', 'uRT', 'uWH', 'wRT', 'wWH'])
    expect(new Set(plan.rows.map(r => r.to))).toEqual(new Set([1599]))
    expect(plan.rows[0]).toMatchObject({ colours: 5, median: 60, sold90: 6 })
  })

  it('low sales is judged on the colour: one product selling well stops the cut on all of them', () => {
    const plan = planFrom(hoodies({ WH: [2, 40, 2] }))   // Men and Unisex barely sell, Women does
    expect(plan.rows.map(last).sort()).toEqual(['mRT', 'uRT', 'wRT'])
  })

  it('2 colours on 3 products each are 2 colours, not 6: no cut', () => {
    expect(planFrom(hoodies().filter(p => /WH|RT/.test(p.id))).cut).toBe(0)
  })

  it('a cut product whose colour is no longer picked goes back, its sister products are untouched', () => {
    const ps = hoodies({ WH: [2, 40, 2] })
    const i = ps.findIndex(p => p.id.endsWith('/mWH'))
    ps[i] = { ...ps[i], variants: { nodes: ps[i].variants.nodes.map(v => ({ ...v, price: '1599' })) }, base: { value: JSON.stringify(Object.fromEntries(ps[i].variants.nodes.map(v => [v.id, 1699]))) } }
    const wh = planFrom(ps).rows.filter(r => /WH$/.test(r.productId))
    expect(wh.map(r => [last(r), r.action, r.to])).toEqual([['mWH', 'restore', 1699]])
  })

  it('jackets: Nehru, Bandhgala and Modi share SMANJ stock, so they are one product code with one days-of-stock figure', () => {
    const jackets = Object.entries({ DB: 300, RT: 60, BL: 50, FA: 40 }).flatMap(([c, q]) =>
      ([['n', 'SMANJ', 200], ['b', 'SMABJ', 1], ['m', 'SMAMJ', 1]] as const).map(([g, tag, sold]) => item(`${g}${c}`, tag, `SMANJ${c}`, [q], c === 'DB' ? 1 : sold)))
    const plan = planFrom(jackets, { SMANJ: 66, SMABJ: 7, SMAMJ: 7 })
    expect(plan.styles).toBe(1)
    expect(new Set(plan.report!.map(r => r.code))).toEqual(new Set(['SMANJ']))
    expect(plan.report![0].styleDoh).toBe(66)
    expect(plan.rows.map(last).sort()).toEqual(['bDB', 'mDB', 'nDB'])
    // the sheet lists the shared stock under SMANJ, so its figure decides for all three
    const fast = planFrom(jackets, { SMANJ: 7 })
    expect(fast.cut).toBe(0)
    expect(fast.leftOut).toMatchObject([{ code: 'SMANJ', products: 3, reason: 'Style has 7 days of stock (under 50)' }])
  })

  it('styles that share nothing stay apart', () => {
    const ps = ['a', 'b', 'c'].flatMap((x, i) => [item(`1${x}`, 'SDAA', `SDAA${x}`, [10 + i], 1), item(`2${x}`, 'SDBB', `SDBB${x}`, [10 + i], 1)])
    expect(planFrom(ps).styles).toBe(2)
  })
})

describe('stock price drop: style codes taken out by the owner', () => {
  const style = (code: string) => [[100, 100], [60, 60], [20, 20], [10, 10], [15, 15]].map((q, i) => P('abcde'[i], code, q, 999, { sold90: 1 }))
  it('SDAWC gets no cut and shows under Left out; the same stock under another code is cut', () => {
    expect(planFrom(style('SDCP')).cut).toBe(2)
    const plan = planFrom(style('SDAWC'))
    expect(plan.cut).toBe(0)
    expect(plan.leftOut!.map(l => l.reason)).toEqual(['Taken out by the team', 'Taken out by the team'])
  })
  it('an SDAWC colour that is already cut goes back to full price', () => {
    const ps = style('SDAWC')
    ps[0] = P('a', 'SDAWC', [100, 100], 899, { sold90: 1, base: { value: JSON.stringify({ 'gid://shopify/ProductVariant/a0': 999, 'gid://shopify/ProductVariant/a1': 999 }) } })
    expect(planFrom(ps).rows.find(r => r.productId.endsWith('/a'))).toMatchObject({ action: 'restore', to: 999 })
  })
})

describe('days of stock from the production sheet', () => {
  // same shape as the tab: a per-size block on the left, headers in row 2, another block with the same names on the right
  const tab = (rows: unknown[][], n = 45) => [
    ['DAMK', '', '', '', 'BY PRODUCT CODE'],
    ['', 'Product Code', 'DOQ', 'Current Stock DOH', '20CT', 'Current Stock', 'DOQ', 'Current Stock Days', 'Inprocess days', 'PRODUCT CODE', 'DOQ', 'Current Stock Days'],
    ['', 'SDAFD', 2.4, 23, 'PRODUCT CODE', 0, 0, 0, 0, 'SDCP', 1, 999],
    ...rows.map(r => ['', 'SDXX', 1, 1, ...r]),
    ...Array.from({ length: n }, (_, i) => ['', '', '', '', `SDZ${10 + i}`, 100, 1, 100, 0]),
  ]
  it('reads the product code block by its headers and rounds as the sheet shows it', () => {
    const d = parseOosDoh(tab([['SDBTJ', 339, 34.5, 9.83, 3], ['SDCP', 13344, 260.01, 51.32, 5]]))
    expect([d.get('SDBTJ'), d.get('SDCP'), d.get('SDAFD')]).toEqual([10, 51, undefined])
  })
  it('no daily order quantity, an empty cell or #N/A is no figure', () => {
    const d = parseOosDoh(tab([['SDTFP', 716, 0, 0, 0], ['SMFCS', 222, 10.87, '', 0], ['SDLP', 5, 1, '#N/A', 0]]))
    expect(['SDTFP', 'SMFCS', 'SDLP'].map(c => d.has(c))).toEqual([false, false, false])
  })
  it('a changed layout or a half-empty sheet throws, so no list is built', () => {
    expect(() => parseOosDoh([['a', 'b'], ['c', 'd']])).toThrow(/not found/)
    expect(() => parseOosDoh(tab([], 5))).toThrow(/only 5/)
  })
})

describe('stock price drop: home and Shop All files follow an Apply', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { refreshListingFiles } = require('../stock-price-drop-job') as typeof import('../stock-price-drop-job')
  const env = { ...process.env }
  afterEach(() => { process.env = { ...env }; jest.restoreAllMocks() })
  it('publishes both rebuilds with the job key; one failing is reported, not thrown', async () => {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'lister.test'; process.env.CRON_SECRET = 'k'
    jest.spyOn(console, 'error').mockImplementation(() => {})
    const calls: [string, RequestInit][] = []
    const f = (async (u: string, o: RequestInit) => { calls.push([u, o]); return { ok: !u.includes('dhv2'), status: 500 } }) as unknown as typeof fetch
    expect(await refreshListingFiles(f)).toEqual(['subpage-snapshots: ok', 'dhv2-snapshot: failed'])
    expect(calls.map(c => c[0])).toEqual(['https://lister.test/api/shopify/subpage-snapshots', 'https://lister.test/api/shopify/dhv2-snapshot'])
    expect(calls.every(([, o]) => (o.headers as Record<string, string>)['x-cron-key'] === 'k' && o.body === '{"action":"publish"}')).toBe(true)
  })
  it('does nothing on a local run', async () => {
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL
    expect(await refreshListingFiles((() => { throw new Error('called') }) as unknown as typeof fetch)).toEqual([])
  })
})
