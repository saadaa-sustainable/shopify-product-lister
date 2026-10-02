import { rankNav, rankHandles, rankHandle, applyRank, parseHidden, parseKeep, BEST_SELLER, type NavStats, type HiddenEntry } from '../nav-rank'
import type { NavSection } from '../nav-entries'

const st = (sold30: number, stock: number, products = 4) => ({ sold30, stock, products })

const item = (title: string, url: string, badge = '') =>
  ({ type: 'category_item', settings: { title, url, badge_text: badge } })

// Flat block_order like the live drawer: parent › sub › items, a second sub, a second parent.
function section(): NavSection {
  return {
    block_order: ['pw', 'sb', 'all', 'a', 'b', 'pg', 'c', 'd', 'st', 'e', 'f', 'pm', 'sm', 'g', 'h'],
    blocks: {
      pw: { type: 'category_parent', settings: { title: 'SHOP WOMEN' } },
      sb: { type: 'category_sub', settings: { title: 'All Bottoms' } },
      all: item('Shop All Bottoms', 'shopify://collections/all-bottoms'),
      a: item('Pants', 'shopify://collections/pants'),
      b: item('Shorts', '/collections/shorts'),
      pg: item('Size Guide', 'shopify://pages/size-guide'),
      c: item('Skirts', 'shopify://collections/skirts', 'NEW'),
      d: item('Palazzos', 'shopify://collections/palazzos'),
      st: { type: 'category_sub', settings: { title: 'All Tops' } },
      e: item('Shirts', 'shopify://collections/shirts'),
      f: item('Tees', 'shopify://collections/tees'),
      pm: { type: 'category_parent', settings: { title: 'SHOP MEN' } },
      sm: { type: 'category_sub', settings: { title: 'All Tops' } },
      g: item('Polos', 'shopify://collections/polos'),
      h: item('Kurtas', 'shopify://collections/kurtas'),
    },
  }
}

const STATS: NavStats = {
  'all-bottoms': st(9999, 9999), // ignored: Shop All keeps its slot
  pants: st(10, 100),  // 0.07 + 0.30 = 0.37
  shorts: st(100, 10), // 0.70 + 0.03 = 0.73
  skirts: st(50, 50),  // 0.35 + 0.15 = 0.50
  palazzos: st(100, 0), // joint best seller but out of stock → bottom
  shirts: st(1, 1),
  tees: st(5, 5),
  polos: st(3, 3),
  kurtas: st(1, 1),
}

const listOf = (r: ReturnType<typeof rankNav>, label: string, n = 0) =>
  r.lists.filter(l => l.label === label)[n].items.map(i => i.id)

describe('rankNav', () => {
  it('orders by score, zero stock last, Shop All and page links keep their slot', () => {
    const r = rankNav(section(), STATS)
    // slots: all(fixed) _ _ pg(fixed) _ _  ← shorts, skirts, pants, palazzos
    expect(listOf(r, 'All Bottoms')).toEqual(['all', 'b', 'c', 'pg', 'a', 'd'])
    expect(r.order.slice(2, 8)).toEqual(['all', 'b', 'c', 'pg', 'a', 'd'])
  })

  it('reports sold30 / stock / old position, and nulls for fixed rows', () => {
    const r = rankNav(section(), STATS)
    const bottoms = r.lists.find(l => l.label === 'All Bottoms')!
    const shorts = bottoms.items.find(i => i.id === 'b')!
    expect(shorts).toMatchObject({ sold30: 100, stock: 10, was: 3, fixed: false, handle: 'shorts' })
    expect(bottoms.items.find(i => i.id === 'all')).toMatchObject({ sold30: null, stock: null, fixed: true, was: 1 })
    expect(bottoms.items.find(i => i.id === 'pg')).toMatchObject({ fixed: true, was: 4 })
  })

  it('ranks each sub-list on its own and leaves non-items alone', () => {
    const r = rankNav(section(), STATS)
    expect(listOf(r, 'All Tops', 0)).toEqual(['f', 'e'])
    expect(listOf(r, 'All Tops', 1)).toEqual(['g', 'h'])
    expect(r.lists.find(l => l.id === 'sm')!.moved).toBe(false)
    expect(r.changed).toBe(2)
    for (const id of ['pw', 'sb', 'st', 'pm', 'sm']) expect(r.order.indexOf(id)).toBe(section().block_order.indexOf(id))
  })

  it('unknown collections keep their slot; input section is not mutated', () => {
    const s = section()
    const before = s.block_order.slice()
    const r = rankNav(s, { ...STATS, skirts: null })
    expect(listOf(r, 'All Bottoms')).toEqual(['all', 'b', 'a', 'pg', 'c', 'd'])
    expect(s.block_order).toEqual(before)
  })

  it('all-zero sales still ranks by stock (no divide by zero)', () => {
    const z: NavStats = { shirts: st(0, 1), tees: st(0, 9) }
    expect(listOf(rankNav(section(), z), 'All Tops', 0)).toEqual(['f', 'e'])
  })
})

describe('hide / un-hide', () => {
  const NOW = '2026-10-02T00:00:00.000Z'
  const rec = (blockId: string): HiddenEntry => ({ blockId, title: 't', handle: 'h', sub: 's', reason: 'r', products: 4, hiddenAt: NOW })
  const off = (s: NavSection, id: string) => { (s.blocks[id] as { disabled?: boolean }).disabled = true; return s }
  const isOff = (s: NavSection, id: string) => !!(s.blocks[id] as { disabled?: boolean }).disabled

  it('hides a collection at 0 stock and starts tracking it', () => {
    const r = rankNav(section(), STATS, { now: NOW })
    expect(r.hide).toEqual(['d'])
    expect(r.lists[0].hide).toEqual(['d'])
    expect(r.lists[0].items.find(i => i.id === 'd')).toMatchObject({ willHide: true, disabled: true, products: 4 })
    expect(r.tracked).toEqual([{
      blockId: 'd', title: 'Palazzos', handle: 'palazzos', sub: 'SHOP WOMEN › All Bottoms',
      reason: 'All 4 active products at 0 stock', products: 4, hiddenAt: NOW,
    }])
  })

  it('does not re-hide an already hidden row', () => {
    const r = rankNav(off(section(), 'd'), STATS, { tracked: [rec('d')] })
    expect(r.hide).toEqual([])
    expect(r.tracked).toEqual([rec('d')])
  })

  it('un-hides a row it hid itself once stock is back, and stops tracking it', () => {
    const r = rankNav(off(section(), 'd'), { ...STATS, palazzos: st(100, 5) }, { tracked: [rec('d')] })
    expect(r.unhide).toEqual(['d'])
    expect(r.lists[0].items.find(i => i.id === 'd')).toMatchObject({ willUnhide: true, disabled: false })
    expect(r.tracked).toEqual([])
  })

  it('never un-hides a row someone hid by hand', () => {
    const r = rankNav(off(section(), 'a'), STATS, { tracked: [] })
    expect(r.unhide).toEqual([])
    expect(r.lists[0].items.find(i => i.id === 'a')!.disabled).toBe(true)
  })

  it('drops a tracked id that someone un-hid by hand', () => {
    expect(rankNav(section(), { ...STATS, palazzos: st(1, 1) }, { tracked: [rec('d')] }).tracked).toEqual([])
  })

  it('parseHidden keeps well-formed entries only', () => {
    expect(parseHidden(JSON.stringify([rec('x'), { title: 'no id' }, 'junk']))).toEqual([rec('x')])
    expect(parseHidden('not json')).toEqual([])
    expect(parseHidden(null)).toEqual([])
  })

  it('applyRank writes order and flags', () => {
    const s = off(section(), 'e')
    const r = rankNav(s, { ...STATS, shirts: st(1, 2) }, { tracked: [rec('e')] })
    applyRank(s, r)
    expect(s.block_order).toEqual(r.order)
    expect(isOff(s, 'd')).toBe(true)
    expect(isOff(s, 'e')).toBe(false)
  })
})

// One sub-list of plain collection links, for the badge rules.
function list(rows: [string, string][]): NavSection {
  const blocks: NavSection['blocks'] = { s: { type: 'category_sub', settings: { title: 'All Tops' } } }
  for (const [id, badge] of rows) blocks[id] = item(id, `shopify://collections/${id}`, badge)
  return { block_order: ['s', ...rows.map(r => r[0])], blocks }
}
const ids = (r: ReturnType<typeof rankNav>) => r.lists[0].items.map(i => i.id)
const change = (r: ReturnType<typeof rankNav>, id: string) => r.lists[0].items.find(i => i.id === id)!.badgeChange

describe('Best Seller / NEW', () => {
  it('top 2 become Best Seller, NEW rows come right after, stray Best Seller cleared', () => {
    const s = list([['p', ''], ['q', 'Best Seller'], ['r', 'new'], ['t', ''], ['u', '']])
    const r = rankNav(s, { p: st(50, 5), q: st(1, 1), r: st(2, 2), t: st(40, 4), u: st(30, 3) })
    expect(ids(r)).toEqual(['p', 't', 'r', 'u', 'q'])
    expect(r.bestAdd).toEqual(['p', 't'])
    expect(r.bestRemove).toEqual(['q'])
    expect(change(r, 'q')).toBe('remove')
    applyRank(s, r)
    expect(s.blocks.p.settings).toMatchObject(BEST_SELLER)
    expect(s.blocks.q.settings).toMatchObject({ badge_text: '' })
  })

  it('a NEW row that ranks top 2 becomes Best Seller', () => {
    const r = rankNav(list([['p', 'NEW'], ['q', ''], ['r', '']]), { p: st(9, 9), q: st(5, 5), r: st(1, 1) })
    expect(ids(r)).toEqual(['p', 'q', 'r'])
    expect(r.bestAdd).toEqual(['p', 'q'])
  })

  it('a 2-link list keeps both links, gives no badge, still clears a stray one', () => {
    const r = rankNav(list([['p', 'Best Seller'], ['q', '']]), { p: st(1, 1), q: st(9, 9) })
    expect(ids(r)).toEqual(['q', 'p'])
    expect(r.bestAdd).toEqual([])
    expect(r.bestRemove).toEqual(['p'])
  })

  it('a top-2 row without sales keeps its place but gets no badge', () => {
    const r = rankNav(list([['p', ''], ['q', ''], ['r', 'new'], ['t', '']]), { p: st(10, 10), q: st(0, 9), r: st(0, 1), t: st(0, 2) })
    expect(ids(r)).toEqual(['p', 'q', 'r', 't'])
    expect(r.bestAdd).toEqual(['p'])
    expect(change(r, 'q')).toBeNull()
  })

  it('hidden rows do not count as visible for the 3+ guard', () => {
    const r = rankNav(list([['p', ''], ['q', ''], ['r', '']]), { p: st(9, 9), q: st(5, 5), r: st(3, 0) })
    expect(r.hide).toEqual(['r'])
    expect(r.bestAdd).toEqual([])
  })
})

describe('never auto-hide (custom.nav_rank_keep)', () => {
  it('a kept row at 0 stock is not hidden, still ranks after stocked rows', () => {
    const r = rankNav(section(), STATS, { keep: ['d'] })
    expect(r.hide).toEqual([])
    expect(listOf(r, 'All Bottoms')).toEqual(['all', 'b', 'c', 'pg', 'a', 'd'])
    expect(r.lists[0].items.find(i => i.id === 'd')).toMatchObject({ kept: true, willHide: false, disabled: false })
    expect(r.tracked).toEqual([])
  })

  it('parseKeep keeps well-formed entries only', () => {
    const e = { blockId: 'd', title: 'Palazzos', keptAt: '2026-10-02T00:00:00Z', by: 'x@y' }
    expect(parseKeep(JSON.stringify([e, { title: 'no id' }]))).toEqual([e])
    expect(parseKeep('nope')).toEqual([])
  })
})

describe('rankHandles / rankHandle', () => {
  it('collects collection handles, skipping Shop All and pages', () => {
    expect(rankHandles(section()).sort()).toEqual(['kurtas', 'palazzos', 'pants', 'polos', 'shirts', 'shorts', 'skirts', 'tees'])
  })
  it('parses shopify:// and /collections/ links', () => {
    expect(rankHandle('shopify://collections/x-y')).toBe('x-y')
    expect(rankHandle('/collections/z?sort=1')).toBe('z')
    expect(rankHandle('shopify://pages/p')).toBeNull()
  })
})
