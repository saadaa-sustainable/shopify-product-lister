import { colourCode, MAX_HIDE, parseMaking, planLowStock, runLowStock, searchText, swatchUpdates, TABS, tabsOf, type Colour } from '@/lib/goodbye-low-stock'
import type { ShopifyClient } from '@/lib/shopify-client'

const NOW = Date.parse('2026-12-22T00:00:00Z')
const c = (id: string, stock: number, o: Partial<Colour> = {}): Colour => ({
  id, handle: `h-${id}`, title: `Women ${id}`, type: 'Pants', status: 'ACTIVE', tags: [], createdAt: '2025-01-01T00:00:00Z', options: ['Size'], sku: `SD${id}`, stock, swatches: null, parts: [], ...o })
const filler = Array.from({ length: 300 }, (_, i) => c(`f${i}`, 50))
const plan = (active: Colour[], hidden: Colour[] = [], lists = { women: [] as string[], men: [] as string[] }, making = new Map<string, number>()) => planLowStock([...active, ...filler], hidden, lists, making, NOW)
const ids = (l: { id: string }[]) => l.map(x => x.id)

describe('planLowStock', () => {
  it('moves at 14 and stays at exactly 15', () => expect(ids(plan([c('a', 14), c('b', 15), c('z', 0)]).hide)).toEqual(['a', 'z']))
  it('brings back at 15, not at 14', () => {
    const p = plan([], [c('a', 15, { status: 'UNLISTED' }), c('b', 14, { status: 'UNLISTED' })], { women: ['a', 'b'], men: [] })
    expect(ids(p.show)).toEqual(['a']); expect(p.lists.women).toEqual(['b']); expect([...p.hidden]).toEqual(['b'])
  })
  it('keeps the agreed exceptions on normal pages, with the reason', () => {
    const p = plan([c('make', 1), c('part', 1), c('set', 1, { parts: ['part'] }), c('hood', 1, { type: 'Hoodie' }), c('new', 1, { createdAt: '2026-10-01T00:00:00Z' }), c('tag', 1, { tags: ['new_color_launch_products'] })], [], undefined, new Map([['SDmake', 40]]))
    expect(p.hide).toEqual([]); expect(p.kept.map(k => k.id)).toEqual(['make', 'part', 'hood', 'new', 'tag'])
  })
  it('never touches paused (pre-launch), A/B copies or packs', () =>
    expect(plan([c('p', 0, { tags: ['PAUSE'] }), c('ab', 0, { tags: ['ab-hide'] }), c('pack', 0, { options: ['Colour', 'Size'] })]).hide).toEqual([]))
  it('ends a new launch after 16 weeks', () => expect(ids(plan([c('old', 1, { createdAt: '2026-08-31T00:00:00Z' }), c('new', 1, { createdAt: '2026-09-02T00:00:00Z' })]).hide)).toEqual(['old']))
  it('stops on a stock glitch or a short read', () => {
    expect(plan(Array.from({ length: MAX_HIDE + 1 }, (_, i) => c(`g${i}`, 0))).stop).toMatch(/limit 25/)
    expect(planLowStock([c('a', 0)], [], { women: [], men: [] }, new Map(), NOW).stop).toMatch(/only 1 active/)
  })
  it('sorts Goodbye tabs by title, then style code', () => {
    expect(tabsOf({ title: 'Men Shirt', sku: 'SU1' })).toEqual(['men']); expect(tabsOf({ title: 'Unisex Tee', sku: 'SU1' })).toEqual(['women', 'men']); expect(tabsOf({ title: 'Black Pant', sku: 'SM1' })).toEqual(['men'])
  })
})

describe('swatchUpdates', () => {
  it('takes a hidden colour out of its siblings, not out of its own list', () =>
    expect(swatchUpdates([c('a', 1, { swatches: ['a', 'b'] }), c('b', 50, { swatches: ['a', 'b'] })], new Set(['a']), [])).toEqual([{ id: 'b', next: ['b'] }]))
  it('puts it back everywhere, including a colour launched meanwhile, and leaves other hidden ones out', () => {
    const out = swatchUpdates([c('a', 20, { swatches: ['a', 'b', 'h'] }), c('b', 50, { swatches: ['b', 'n'] }), c('n', 50, { swatches: ['b', 'n'] }), c('h', 1, { swatches: ['a', 'b', 'h'] })], new Set(['h']), ['a'])
    expect(Object.fromEntries(out.map(o => [o.id, o.next]))).toEqual({ a: ['a', 'b', 'n'], b: ['b', 'n', 'a'], n: ['b', 'n', 'a'] })
  })
})

it('builds the text search matches on', () =>
  expect(searchText({ title: 'Women Beige Wide-Leg Pants', type: 'Pants', sku: 'SDBWPBE', tags: ['PAUSE', 'SDBWP', 'women'] })).toBe('women beige wide leg pants pants sdbwpbe sdbwp'))

it('reads the colour code and the production sheet strictly', () => {
  expect(colourCode(['SDWPBE_XS', 'SDBWPBE_S', 'SDBWPBE_M', null])).toBe('SDBWPBE')
  expect(() => parseMaking([['x']])).toThrow(/TOTAL \(IN PROCESS\)/)
  expect(() => parseMaking([['', '', '', '', '', '', 'SKU', 'TOTAL (IN PROCESS)'], ['', '', '', '', '', '', 'A', 5]])).toThrow(/only 1/)
})

/** A tiny store: proves the order of writes and that a second run changes nothing. */
jest.mock('@/lib/change-log', () => ({ loadCredentials: async () => ({}) }))
jest.mock('googleapis', () => ({ google: { auth: { GoogleAuth: class {} }, sheets: () => ({ spreadsheets: { values: { get: async () => ({ data: { values: [[...Array(6).fill(''), 'SKU', 'TOTAL (IN PROCESS)'], ...Array.from({ length: 100 }, (_, i) => [...Array(6).fill(''), `X${i}`, 0])] } }) } } }) } }))
describe('runLowStock', () => {
  const store = (stockA: number) => {
    const P = new Map([...filler, c('a', stockA, { swatches: ['a', 'b'] }), c('b', 50, { swatches: ['a', 'b'] })].map(p => [p.id, structuredClone(p)]))
    const lists: Record<string, string> = {}, search: Record<string, string> = {}, log: string[] = []
    let refuse = ''
    const node = (p: Colour) => ({ id: p.id, handle: p.handle, title: p.title, productType: p.type, status: p.status, tags: p.tags, createdAt: p.createdAt, options: p.options.map(name => ({ name })), variants: { nodes: [{ sku: `${p.sku}_S`, inventoryQuantity: p.stock }] }, pv: p.swatches && { value: JSON.stringify(p.swatches) }, si: null })
    const graphql = async (q: string, v: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (q.includes('products(')) return { products: { pageInfo: { hasNextPage: false, endCursor: '' }, nodes: [...P.values()].filter(p => p.status === 'ACTIVE').map(node) } }
      if (q.includes('collection(')) return { women: { m: lists[TABS.women] ? { value: lists[TABS.women] } : null, s: search[TABS.women] ? { value: search[TABS.women] } : null }, men: { m: lists[TABS.men] ? { value: lists[TABS.men] } : null, s: search[TABS.men] ? { value: search[TABS.men] } : null } }
      if (q.includes('nodes(ids')) return { nodes: v.ids.map((i: string) => P.has(i) ? node(P.get(i)!) : null) }
      if (q.includes('metafieldsSet')) { for (const m of v.m) { log.push(`meta ${m.key} ${m.ownerId}`); if (m.key === 'goodbye_low_stock') lists[m.ownerId] = m.value; else if (m.key === 'goodbye_low_stock_search') search[m.ownerId] = m.value; else P.get(m.ownerId)!.swatches = JSON.parse(m.value) } return { metafieldsSet: { userErrors: [] } } }
      if (q.includes('productUpdate')) { if (refuse === v.p.status) return { productUpdate: { userErrors: [{ message: 'no' }] } }; P.get(v.p.id)!.status = v.p.status; log.push(`${v.p.status} ${v.p.id}`); return { productUpdate: { userErrors: [] } } }
      for (const m of q.matchAll(/(tagsAdd|tagsRemove)\(id: "([^"]+)", tags: \["([^"]+)"\]/g)) { const p = P.get(m[2])!; p.tags = m[1] === 'tagsAdd' ? [...p.tags, m[3]] : p.tags.filter(t => t !== m[3]); log.push(`${m[1]} ${m[2]}`) }
      return {}
    }
    return { P, lists, search, log, client: { graphql } as unknown as ShopifyClient, refuse: (s: string) => { refuse = s } }
  }
  it('dry run writes nothing', async () => { const s = store(3); const r = await runLowStock(s.client, false); expect(r.plan.hide).toHaveLength(1); expect(s.log).toEqual([]) })
  it('goes out, settles, comes back whole', async () => {
    const s = store(3)
    expect((await runLowStock(s.client, true)).result).toMatchObject({ hidden: [{ id: 'a' }], errors: [] })
    expect(s.log[0]).toMatch(/goodbye_low_stock/)
    expect(s.P.get('a')).toMatchObject({ status: 'UNLISTED', tags: ['PAUSE'], swatches: ['a', 'b'] }); expect(s.P.get('b')!.swatches).toEqual(['b'])
    expect(JSON.parse(s.search[TABS.women])).toEqual([['h-a', 'women a pants sda']])
    s.log.length = 0; await runLowStock(s.client, true); expect(s.log).toEqual([])
    s.P.get('a')!.stock = 15; await runLowStock(s.client, true)
    expect(s.P.get('a')).toMatchObject({ status: 'ACTIVE', tags: [] }); expect(s.P.get('b')!.swatches).toEqual(['b', 'a']); expect(JSON.parse(s.lists[TABS.women])).toEqual([]); expect(JSON.parse(s.search[TABS.women])).toEqual([])
  })
  it('keeps the swatches and leaves no PAUSE behind when Shopify refuses the move, and retries a refused return', async () => {
    const s = store(3); s.refuse('UNLISTED')
    expect((await runLowStock(s.client, true)).result!.errors).toHaveLength(1)
    expect(s.P.get('a')).toMatchObject({ status: 'ACTIVE', tags: [] }); expect(s.P.get('b')!.swatches).toEqual(['a', 'b'])
    s.refuse(''); await runLowStock(s.client, true); s.P.get('a')!.stock = 40; s.refuse('ACTIVE'); await runLowStock(s.client, true)
    expect(JSON.parse(s.lists[TABS.women])).toEqual(['a'])
    s.refuse(''); await runLowStock(s.client, true); expect(s.P.get('a')!.status).toBe('ACTIVE')
  })
})
