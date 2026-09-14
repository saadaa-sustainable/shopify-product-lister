import { groupOf, buildGroups } from '@/lib/discover-map'

describe('discover map', () => {
  it('groups types the way the storefront tabs expect', () => {
    expect(groupOf('Men Short Sleeve Shirt')).toBe('Shirts')
    expect(groupOf('Tailored Cotton Shorts')).toBe('Pants')
    expect(groupOf('Flat Knit Polo')).toBe('T-Shirts')
    expect(groupOf('Airy Linen Nehru Jacket')).toBe('More')
  })
  it('fronts each type with an in-stock rep and spreads colours across cards', () => {
    const p = (handle: string, ptype: string, rank: number, colour: string, gt0 = 5) => ({ handle, ptype, rank, inv: gt0 * 10, skuCount: 5, skuGt0: gt0, image: `https://cdn/${handle}.jpg`, colour })
    const out = buildGroups([p('a-black', 'Women Cotton Pant', 0, 'Black'), p('b-black', 'Women Wide Leg Pant', 1, 'Black'), p('b-blue', 'Women Wide Leg Pant', 2, 'Blue'), p('c', 'Women Flared Dress', 3, 'Black', 0)])
    expect(out.map(g => g.group)).toEqual(['Pants'])   // the dress has no stock, so no card
    expect(out[0].cards.map(c => c.handle)).toEqual(['a-black', 'b-blue'])   // second card skips the colour already used
    expect(out[0].cards[0].image).toBe('https://cdn/a-black.jpg?width=520')
  })
})
