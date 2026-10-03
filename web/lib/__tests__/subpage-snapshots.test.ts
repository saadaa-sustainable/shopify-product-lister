import {
  parseSubPage, trimNode, buildSnapshot, genderOf, rankCategories, diffSnapshots, guardSnapshot, summaryLine,
  type SnapNode, type Snapshot, type SubPage,
} from '../subpage-snapshots'

const node = (id: number, title: string, cat: string, u30: number, inv: number, tags: string[] = []): SnapNode =>
  ({ id: `gid://shopify/Product/${id}`, title, handle: `p${id}`, tags, productType: cat, totalInventory: inv, catName: { value: cat }, u30 })

const snap = (nodes: SnapNode[], t = 1000): Snapshot => ({ t, format: 2, nodes })

const PAGE: SubPage = { template: 'templates/collection.shop-sub-shirts.json', title: 'Shop All Shirts', source: 'shop-all-shirts', men: 'm', women: 'w' }

describe('parseSubPage', () => {
  it('strips the leading change-log comment and reads the saw3 settings', () => {
    const raw = `/*\n * IMPORTANT: auto-generated\n */\n/*\n * CHANGE LOG: fork\n */\n${JSON.stringify({ sections: {
      banner: { type: 'collection-banner', settings: {} },
      off: { type: 'shop-all-women-6', disabled: true, settings: { source_collection: 'ignored' } },
      shop_all_women_6: { type: 'shop-all-women-6', settings: {
        source_collection: 'shop-all-shirts', popup_title: 'Shop All Shirts',
        ff_men_collection: 'shop-all-men-shirts-2', ff_women_collection: 'shop-all-women-shirts-2',
      } },
    } })}`
    expect(parseSubPage('t.json', raw)).toEqual({
      template: 't.json', title: 'Shop All Shirts', source: 'shop-all-shirts',
      men: 'shop-all-men-shirts-2', women: 'shop-all-women-shirts-2',
    })
    expect(parseSubPage('bad.json', '{ nope')).toBeNull()
  })
})

describe('trimNode / buildSnapshot (saw3_catalog.py parity)', () => {
  it('drops what the engine never reads and compacts variants', () => {
    const raw = {
      id: 'gid://shopify/Product/42', title: 'Women Shirt', onlineStoreUrl: 'x', totalInventory: 5,
      catName: null, catImg: { value: 'gid', reference: null }, colorMeta: { value: 'White' }, ownRating: null, plPrice: null,
      variants: { edges: [
        { node: { id: 'v1', availableForSale: true, price: { amount: '999.0' }, compareAtPrice: { amount: '1499.0' }, quantityAvailable: 3, selectedOptions: [{ name: 'Color', value: 'White' }, { name: 'Size', value: 'M' }] } },
        { node: { id: 'v2', availableForSale: false, price: { amount: '999.0' }, compareAtPrice: null, quantityAvailable: null, selectedOptions: [{ name: 'Title', value: 'x' }] } },
      ] },
    }
    const { body, snapshot } = buildSnapshot([raw], new Map([['42', 7]]), 123)
    expect(snapshot.nodes[0]).toEqual({
      id: 'gid://shopify/Product/42', title: 'Women Shirt', totalInventory: 5,
      catImg: { value: 'gid' }, colorMeta: { value: 'White' }, ownRating: null, // ownRating is not in the drop list
      variantData: [['M', 3, '999.0', '1499.0'], ['Default', 0, '999.0', null]],
      u30: 7,
    })
    expect(body.startsWith('{"t":123,"format":2,"nodes":[{"id":')).toBe(true)
    expect(trimNode({ id: 'gid://shopify/Product/9', variants: { edges: [] } }, new Map()).u30).toBe(0)
  })
})

describe('ranking', () => {
  it('reads gender from tags first, then the title prefix', () => {
    expect(genderOf(node(1, 'Men Oxford', 'Shirt', 0, 0, ['Women Topwear']))).toBe('women')
    expect(genderOf(node(1, 'Oxford', 'Shirt', 0, 0, ['men bottomwear']))).toBe('men')
    expect(genderOf(node(1, 'Men Oxford', 'Shirt', 0, 0))).toBe('men')
    expect(genderOf(node(1, 'Unisex Oxford', 'Shirt', 0, 0))).toBeNull()
  })

  it('scores categories on summed units + stock, colours inside each category', () => {
    // Linen: u 10+0=10, stock 0+100=100 → 0.7 + 0.3 = 1.0. Oxford: u 2, stock 10 → 0.14 + 0.03.
    const nodes = [
      node(1, 'Women Oxford Blue', 'Oxford', 2, 10),
      node(2, 'Women Linen White', 'Linen', 10, 0),
      node(3, 'Women Linen Black', 'Linen', 0, 100),
      node(4, 'Men Linen Grey', 'Linen', 50, 50),
    ]
    const r = rankCategories(nodes, 'women')
    expect(r.map(c => c.name)).toEqual(['Linen', 'Oxford'])
    // White 0.7 vs Black 0.3 — units outweigh stock.
    expect(r[0].top).toEqual(['Women Linen White', 'Women Linen Black'])
    expect(rankCategories(nodes, 'men').map(c => c.name)).toEqual(['Linen'])
  })
})

describe('diffSnapshots', () => {
  const before = snap([
    node(1, 'Women Oxford Blue', 'Oxford', 20, 50),
    node(2, 'Women Linen White', 'Linen', 1, 10),
    node(3, 'Women Kurta Red', 'Kurta', 0, 1),
  ])
  const after = snap([
    node(1, 'Women Oxford Blue', 'Oxford', 0, 5),
    node(2, 'Women Linen White', 'Linen', 30, 60),
    node(4, 'Women Linen Sand', 'Linen', 5, 5),
  ], 2000)

  it('reports rank moves, colour changes, added and removed products', () => {
    const d = diffSnapshots(PAGE, before, after)
    expect(d.changed).toBe(true)
    expect(d.error).toBeUndefined()
    expect(d.added).toEqual(['Women Linen Sand'])
    expect(d.removed).toEqual(['Women Kurta Red'])
    const women = d.genders.find(g => g.gender === 'women')!
    expect(women.categories.map(c => [c.name, c.before, c.after])).toEqual([
      ['Linen', 2, 1], ['Oxford', 1, 2], ['Kurta', 3, null],
    ])
    expect(women.reordered).toBe(true)
    expect(women.coloursChanged).toBe(1) // Linen gained Sand
    expect(d.genders.find(g => g.gender === 'men')!.categories).toEqual([])
    expect(summaryLine(d)).toBe('Shop All Shirts: 3 products (+1 −1) · Women: Linen 2→1, Oxford 1→2, Kurta 3→gone, top colours changed in 1 · Men: order unchanged')
  })

  it('is unchanged when the nodes match, whatever the timestamp', () => {
    expect(diffSnapshots(PAGE, before, snap(before.nodes, 9999)).changed).toBe(false)
  })

  it('handles a page with no snapshot yet', () => {
    const d = diffSnapshots(PAGE, null, after)
    expect(d.beforeT).toBeNull()
    expect(d.added).toHaveLength(3)
    expect(d.error).toBeUndefined()
  })
})

describe('guardSnapshot', () => {
  const four = snap([1, 2, 3, 4].map(i => node(i, `Women ${i}`, 'Linen', 0, 0)))
  it('refuses an empty rebuild', () => {
    expect(guardSnapshot(four, snap([]))).toMatch(/0 products/)
    expect(guardSnapshot(null, snap([]))).toMatch(/0 products/)
  })
  it('refuses a rebuild that loses more than half the products', () => {
    expect(guardSnapshot(four, snap(four.nodes.slice(0, 1)))).toMatch(/more than half/)
    expect(guardSnapshot(four, snap(four.nodes.slice(0, 2)))).toBeNull() // exactly half is allowed
    expect(guardSnapshot(null, snap(four.nodes.slice(0, 1)))).toBeNull()
  })
})
