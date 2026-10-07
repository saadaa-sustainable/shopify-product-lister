import { BROKEN_TAG, isBroken, orderBroken, reorderMoves, syncBrokenInventory, type ScanProduct } from '../broken-inventory'
import type { ShopifyClient } from '../shopify-client'

const prod = (id: number, qty: number[], tags: string[] = ['Women Topwear'], over: Partial<ScanProduct> = {}): ScanProduct =>
  ({ id: `gid://shopify/Product/${id}`, title: `P${id}`, status: 'ACTIVE', tags, qty, ...over })

describe('isBroken', () => {
  it('matches the Broken Sizes gate: >=2 sizes, >=1 in stock, >=half sold out', () => {
    expect(isBroken(prod(1, [0, 0, 3, 0]))).toBe(true)       // 3 of 4 out
    expect(isBroken(prod(1, [0, 5]))).toBe(true)              // exactly half out
    expect(isBroken(prod(1, [0, 2, 3]))).toBe(false)          // 1 of 3 out
    expect(isBroken(prod(1, [0, 0, -2]))).toBe(false)         // fully sold out (negative counts as out)
    expect(isBroken(prod(1, [0, 0, 1, -1]))).toBe(true)
    expect(isBroken(prod(1, [4]))).toBe(false)                // one size only
    expect(isBroken(prod(1, []))).toBe(false)
  })
  it('only active topwear/bottomwear, never Pick Any bundles', () => {
    expect(isBroken(prod(1, [0, 5], ['men bottomwear']))).toBe(true)
    expect(isBroken(prod(1, [0, 5], ['Accessories']))).toBe(false)
    expect(isBroken(prod(1, [0, 5], undefined, { status: 'DRAFT' }))).toBe(false)
    expect(isBroken(prod(1, [0, 5], undefined, { title: 'Pick Any 3 Women Kurta' }))).toBe(false)
    expect(isBroken(prod(1, [0, 5], ['women bottomwear', 'ab-hide']))).toBe(false)   // A/B copy
  })
})

describe('orderBroken', () => {
  it('puts goodbye_edition first and keeps best-selling order inside each group', () => {
    const list = [{ id: 'a', tags: [] }, { id: 'b', tags: ['goodbye_edition'] }, { id: 'c', tags: ['x'] }, { id: 'd', tags: ['Goodbye_Edition '] }]
    expect(orderBroken(list).map(p => p.id)).toEqual(['b', 'd', 'a', 'c'])
  })
})

describe('reorderMoves', () => {
  const apply = (cur: string[], moves: { id: string; newPosition: string }[]) => {
    const arr = [...cur]
    for (const m of moves) { arr.splice(arr.indexOf(m.id), 1); arr.splice(Number(m.newPosition), 0, m.id) }
    return arr
  }
  it('produces sequential moves that reach the target order, none when already there', () => {
    const cur = ['a', 'b', 'c', 'd', 'e']
    const want = ['d', 'a', 'e', 'b', 'c']
    expect(apply(cur, reorderMoves(cur, want))).toEqual(want)
    expect(reorderMoves(want, want)).toEqual([])
  })
})

describe('syncBrokenInventory', () => {
  const gid = (n: number) => `gid://shopify/Product/${n}`
  const node = (p: ScanProduct) => ({ id: p.id, title: p.title, status: p.status, tags: p.tags, variants: { nodes: p.qty.map(q => ({ inventoryQuantity: q })) } })
  const page = <T>(nodes: T[]) => ({ pageInfo: { hasNextPage: false, endCursor: 'x' }, nodes })

  function fake(products: ScanProduct[], best: { id: string; tags: string[] }[], manual: string[], count = best.length) {
    const calls: string[] = []
    const graphql = jest.fn(async (q: string, v?: { moves?: unknown }) => {
      calls.push(q)
      if (q.includes('products(first: 100')) return { products: page(products.map(node)) }
      if (q.startsWith('mutation {')) return Object.fromEntries([...q.matchAll(/(m\d+):/g)].map(m => [m[1], { userErrors: [] }]))
      if (q.includes('productsCount')) return { collection: { productsCount: { count } } }
      if (q.includes('sortKey: BEST_SELLING')) return { collection: { products: page(best) } }
      if (q.includes('sortKey: MANUAL')) return { collection: { products: page(manual.map(id => ({ id, tags: [] }))) } }
      if (q.includes('collectionReorderProducts')) return { collectionReorderProducts: { job: { id: 'j', done: false }, userErrors: [], moves: v?.moves } }
      throw new Error(`unexpected query ${q}`)
    })
    return { client: { graphql } as unknown as ShopifyClient, graphql, calls }
  }

  it('tags new, untags recovered/drafted, and re-sorts goodbye first', async () => {
    const products = [
      prod(1, [0, 5]),                                           // newly broken
      prod(2, [0, 5], ['Men Topwear', BROKEN_TAG, 'goodbye_edition']), // stays
      prod(3, [5, 5], ['Women Bottomwear', BROKEN_TAG]),           // recovered
      prod(4, [0, 5], ['Women Topwear', BROKEN_TAG], { status: 'ARCHIVED' }),
    ]
    const best = [{ id: gid(1), tags: [] }, { id: gid(2), tags: ['goodbye_edition'] }]
    const { client, graphql, calls } = fake(products, best, [gid(1), gid(2)])
    const r = await syncBrokenInventory(client, { publish: true, wait: async () => {} })
    expect(r).toMatchObject({ ok: true, broken: 2, goodbyeFirst: 1, before: 3, added: ['P1'], removed: ['P3', 'P4'], reordered: true })
    expect(calls.filter(q => q.includes('tagsAdd')).join()).toContain(gid(1))
    const removeCall = calls.find(q => q.includes('tagsRemove'))!
    expect(removeCall).toContain(gid(3)); expect(removeCall).toContain(gid(4)); expect(removeCall).not.toContain(gid(2))
    const reorder = graphql.mock.calls.find(([q]) => q.includes('collectionReorderProducts'))!
    expect((reorder[1] as { moves: unknown }).moves).toEqual([{ id: gid(2), newPosition: '0' }])
  })

  it('batches tag mutations 20 per request and skips the reorder when the order already matches', async () => {
    const products = Array.from({ length: 45 }, (_, i) => prod(i + 1, [0, 1]))
    const best = products.map(p => ({ id: p.id, tags: p.tags }))
    const { client, calls } = fake(products, best, best.map(p => p.id))
    const r = await syncBrokenInventory(client, { publish: true, wait: async () => {} })
    expect(calls.filter(q => q.includes('tagsAdd'))).toHaveLength(3)
    expect(r.reordered).toBe(false)
    expect(calls.some(q => q.includes('collectionReorderProducts'))).toBe(false)
  })

  it('gives up on the reorder gracefully when the collection count never catches up', async () => {
    const { client, calls } = fake([prod(1, [0, 5])], [], [], 0)
    const r = await syncBrokenInventory(client, { publish: true, wait: async () => {} })
    expect(r.ok).toBe(true)
    expect(r.reordered).toBe(false)
    expect(r.reorderSkipped).toMatch(/expected 1/)
    expect(calls.filter(q => q.includes('productsCount'))).toHaveLength(46) // first check + 45 polls (90 s)
  })

  it('never tags an A/B copy; one already carrying the tag only loses broken-inventory', async () => {
    const products = [
      prod(5, [0, 5], ['Women Bottomwear', 'ab-hide']),             // broken shape, A/B copy
      prod(6, [0, 5], ['Women Bottomwear', 'ab-hide', BROKEN_TAG]), // copy tagged by mistake
    ]
    const { client, calls } = fake(products, [], [])
    const r = await syncBrokenInventory(client, { publish: true, wait: async () => {} })
    expect(r).toMatchObject({ broken: 0, added: [], removed: ['P6'] })
    expect(calls.some(q => q.includes('tagsAdd'))).toBe(false)
    expect(calls.find(q => q.includes('tagsRemove'))).toContain(`tags: [${JSON.stringify(BROKEN_TAG)}]`)
  })

  it('preview writes nothing', async () => {
    const { client, calls } = fake([prod(1, [0, 5])], [], [])
    const r = await syncBrokenInventory(client, { publish: false })
    expect(r.added).toEqual(['P1'])
    expect(calls.some(q => q.startsWith('mutation'))).toBe(false)
  })
})
