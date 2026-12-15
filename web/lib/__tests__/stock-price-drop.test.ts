import { planFrom, median, type Product } from '../stock-price-drop'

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
