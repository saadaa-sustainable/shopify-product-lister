import { rankSwatchFamilies, swatchStockTargets, type SwatchProduct, type SwatchStock } from '../swatch-rank'

const p = (id: string, refs: string[] | null, overrides: Partial<SwatchProduct> = {}): SwatchProduct => ({
  id, handle: 'colour-' + id, title: 'Style in colour ' + id, label: id, url: 'https://saadaa.in/products/colour-' + id,
  template: 'pdp-v2', styleCodes: ['SDCP'], refs, digest: 'digest-' + id, ...overrides,
})

const at = (sizes: number, inStock: number, units: number): SwatchStock => ({ sizes, inStock, units })
const allStock = (ids: string[]) => new Map(ids.map(id => [id, at(8, 8, 8)]))

describe('rankSwatchFamilies', () => {
  it('prioritises full size runs, then at least half, then keeps the lowest tier in saved order', () => {
    const order = ['low-1', 'some-1', 'all-1', 'some-2', 'low-2', 'all-2', 'zero']
    const products = order.map(id => p(id, order))
    const stock = new Map<string, SwatchStock>([
      ['all-1', at(8, 8, 8)], ['all-2', at(8, 8, 18)],
      ['some-1', at(8, 4, 17)], ['some-2', at(8, 5, 250)],
      ['low-1', at(9, 4, 320)], ['low-2', at(8, 3, 500)], ['zero', at(8, 0, 0)],
    ])
    const [family] = rankSwatchFamilies(products, stock)
    const ranked = ['all-2', 'all-1', 'some-2', 'some-1', 'low-1', 'low-2', 'zero']
    expect(family).toMatchObject({ id: 'colour-low-1', label: 'SDCP', before: order, after: ranked, pages: 7 })
    expect(family.stock).toEqual(ranked.map(label => ({ label, ...stock.get(label) })))
    expect(family.updates).toHaveLength(order.length)
    expect(family.updates[0]).toEqual({
      id: 'low-1', handle: 'colour-low-1', before: order, after: ranked, digest: 'digest-low-1',
    })
  })

  it('uses the majority order for ties and preserves each owner’s hidden slot positions', () => {
    const products = [
      p('10', ['20', 'h', '10', '30']),
      p('20', ['10', '20', 'h', '30']),
      p('30', ['10', '20', '30', 'h']),
      p('h', null, { url: null }),
    ]
    const [family] = rankSwatchFamilies(products, allStock(['10', '20', '30']))
    expect(family.before).toEqual(['10', '20', '30'])
    expect(family.after).toEqual(family.before)
    expect(family.updates).toEqual([
      { id: '10', handle: 'colour-10', before: ['20', 'h', '10', '30'], after: ['10', 'h', '20', '30'], digest: 'digest-10' },
    ])
    const updates = new Map(family.updates.map(change => [change.id, change.after]))
    const applied = products.map(product => ({ ...product, refs: updates.get(product.id) ?? product.refs }))
    expect(rankSwatchFamilies(applied, allStock(['10', '20', '30']))[0].updates).toEqual([])
  })

  it('breaks a majority-count tie by the first numeric owner ID', () => {
    const [family] = rankSwatchFamilies([p('10', ['10', '2']), p('2', ['2', '10'])], allStock(['2', '10']))
    expect(family.id).toBe('colour-2')
    expect(family.before).toEqual(['2', '10'])
    expect(family.updates.map(change => change.id)).toEqual(['10'])
  })

  it('keeps overlapping published lists separate and never adds cross-linked siblings', () => {
    const products = [p('1', ['1', '2']), p('2', ['2', '3']), p('3', ['3', '2']), p('4', ['1', '2'])]
    const stock = new Map([['1', at(8, 8, 8)], ['2', at(8, 8, 10)], ['3', at(8, 8, 16)]])
    expect(swatchStockTargets(products).map(product => product.id)).toEqual(['1', '2', '3'])
    const families = rankSwatchFamilies(products, stock)
    expect(families.map(family => family.after)).toEqual([['2', '1'], ['3', '2']])
    expect(families.flatMap(family => family.updates.map(change => change.id))).toEqual(['1', '2'])
  })

  it.each([
    { invalidRefs: ['1', '2', 'gone'], digest: 'digest-1', reason: /product.*missing/i },
    { invalidRefs: ['1', '2', '2'], digest: 'digest-1', reason: /duplicate.*reference/i },
    { invalidRefs: ['1', '2'], digest: null, reason: /missing.*digest/i },
  ])('holds a family whose update inputs cannot be verified', ({ invalidRefs, digest, reason }) => {
    const [family] = rankSwatchFamilies([p('1', invalidRefs, { digest }), p('2', ['1', '2'])], allStock(['1', '2']))
    expect(family.reason).toMatch(reason)
    expect(family.updates).toEqual([])
  })

  it('holds only the families affected by duplicate catalogue IDs', () => {
    const products = [
      p('1', ['1', '2']), p('2', ['1', '2']), p('2', ['2', '1']),
      p('3', ['3', '4']), p('4', ['3', '4']),
    ]
    const stock = new Map([['1', at(8, 8, 8)], ['2', at(8, 8, 10)], ['3', at(8, 8, 8)], ['4', at(8, 8, 10)]])
    const [first, second] = rankSwatchFamilies(products, stock)
    expect(first).toMatchObject({ reason: expect.stringMatching(/duplicate.*ID/i), updates: [] })
    expect(second.updates.map(change => change.id)).toEqual(['3', '4'])
  })

  it('does not treat missing or invalid inventory as sold out', () => {
    const products = [p('1', ['1', '2']), p('2', ['1', '2'])]
    for (const stock of [allStock(['1']), new Map([['1', at(8, 8, 8)], ['2', at(0, 0, 0)]])]) {
      const [family] = rankSwatchFamilies(products, stock)
      expect(family.reason).toMatch(/stock/i)
      expect(family.updates).toEqual([])
      expect(family.after).toEqual(family.before)
    }
  })

  it('excludes unrelated and unpublished products and holds mixed supported and unsupported pages', () => {
    const products = [
      p('1', ['1', '2']), p('2', ['1', '2'], { template: 'bundle-picker' }),
      p('3', ['1', '2']), p('4', ['1', '2', '4'], { url: null }), p('5', ['5']),
    ]
    expect(swatchStockTargets(products)).toEqual([])
    const [family] = rankSwatchFamilies(products, allStock(['1', '2']))
    expect(family).toMatchObject({ pages: 2, reason: expect.stringMatching(/template/i), updates: [] })
  })

  it('keeps a family within the 25-update atomic limit', () => {
    for (const count of [25, 26]) {
      const ids = Array.from({ length: count }, (_, i) => String(i + 1))
      const stock = allStock(ids)
      stock.set(ids[ids.length - 1], at(8, 8, 50))
      const [family] = rankSwatchFamilies(ids.map(id => p(id, ids)), stock)
      if (count === 25) expect(family.updates).toHaveLength(25)
      else expect(family).toMatchObject({ reason: expect.stringMatching(/25/), updates: [], after: ids })
    }
  })
})
