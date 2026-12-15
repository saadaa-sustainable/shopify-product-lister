import { diffLists, pick, sectionSettings, type Card } from '../dhv2-home-snap'
import { whatChanged, taskLine } from '../nightly-view'

const c = (h: string, sc: string, col: string): Card => ({ h, t: h, pt: 'Women Airy Linen Shirt', col, sc, img: '', price: 1, cmp: 2, sz: '' })
const WHO = { 'women|0': 'Women · Top Wear' }

describe('dhv2 home snapshot diff', () => {
  it('lists rank moves, colour changes, entries and exits per tab', () => {
    const before = { 'women|0': [c('a1', 'sda', 'rose taupe'), c('b1', 'sdb', 'ecru'), c('x1', 'sdx', 'navy')] }
    const after = { 'women|0': [c('b1', 'sdb', 'ecru'), c('a2', 'sda', 'lilac'), c('n1', 'sdn', 'white')] }
    const d = diffLists(before, after, WHO)
    const g = d.genders[0]
    expect(g.gender).toBe('Women · Top Wear')
    expect(g.moves).toEqual([
      expect.objectContaining({ colour: 'Ecru', from: 2, to: 1 }),
      expect.objectContaining({ colour: 'Lilac', was: 'Rose Taupe', from: 1, to: 2 }),
    ])
    expect(d.added).toEqual(['Women · Top Wear: White Airy Linen Shirt'])
    expect(d.removed).toEqual(['Women · Top Wear: Navy Airy Linen Shirt'])
    const v = whatChanged({ diffs: [d] })!
    expect(v.pages[0]).toMatchObject({ title: 'Home · Shop tabs (Dhanteras)', count: '3 cards', removed: d.removed })
  })
  it('an unchanged tab lands in "No change tonight"', () => {
    const l = { 'women|0': [c('a1', 'sda', 'ecru')] }
    expect(whatChanged({ diffs: [diffLists(l, l, WHO)] })!.same).toEqual(['Home · Shop tabs (Dhanteras) · 1 card checked'])
  })
  it('reads the section settings past the template comment', () => {
    const json = '/* auto */\n{"sections":{"x":{"type":"dhv2-home-shop","settings":{"limit":3}}},"order":["x"]}'
    expect(sectionSettings(json)).toMatchObject({ women_collection: 'women-shop-all', limit: 3 })
  })
  it('task line sums the cards per page', () => {
    expect(taskLine('nightly.dhv2_snapshots', { pages: [{ title: 'Home · Shop tabs (Dhanteras)', counts: { 'women|0': 30, 'men|0': 20 } }] }, 'ok'))
      .toBe('Home · Shop tabs: 50 cards published')
  })
})

describe('dhv2 home snapshot pick', () => {
  const tee = (h: string, t: string, inv = 10): Card => ({ h, t, pt: t.replace(/ \w+ Oversized/, ' Oversized'), sc: 'suost', inv, ns: 5, rank: 0, img: 'x', price: 1, cmp: 2, sz: '' })
  const tab = { kind: 'coll', match: 'men-shop-all-tops', codes: {} } as unknown as Parameters<typeof pick>[0]
  it('shows the gender copy instead of the Unisex product of the same style code', () => {
    const list = [tee('unisex-maroon-oversized-t-shirt', 'Unisex Maroon Oversized T-shirt'), tee('men-maroon-oversized-t-shirt', 'Men Maroon Oversized T-shirt')]
    expect(pick(tab, list, 10, 'men').map(p => p.h)).toEqual(['men-maroon-oversized-t-shirt'])
  })
  it('keeps the Unisex product when no copy exists for the gender shown', () => {
    const list = [tee('unisex-maroon-oversized-t-shirt', 'Unisex Maroon Oversized T-shirt'), tee('men-maroon-oversized-t-shirt', 'Men Maroon Oversized T-shirt')]
    expect(pick(tab, list, 10, 'women').map(p => p.h)).toContain('unisex-maroon-oversized-t-shirt')   // Unisex is its own card (not folded into the Men copy's family)
  })
  const sw = (h: string, t: string, sc: string, pt: string): Card => ({ h, t, pt, sc, inv: 10, ns: 5, rank: 0, img: 'x', price: 1, cmp: 2, sz: '' })
  const winter = [
    sw('women-maroon-zip-neck-sweatshirt', 'Women Maroon Zip Neck Sweatshirt', 'suzns', 'Women Zip Neck Sweatshirts'),
    sw('men-maroon-zip-neck-sweatshirt', 'Men Maroon Zip Neck Sweatshirt', 'suzns', 'Men Zip Neck Sweatshirts'),
    sw('unisex-black-zip-neck-sweatshirt', 'Unisex Black Zip Neck Sweatshirt', 'suzns', 'Unisex Zip Neck Sweatshirts'),
  ]
  it('a Winter Wear tab with an extra collection shows the gender copy, then Unisex as its own card', () => {
    const wt = { kind: 'code', match: 'suzns', codes: { suzns: 1 }, extra: 'unisex-shop-all' } as unknown as Parameters<typeof pick>[0]
    expect(pick(wt, winter, 10, 'women').map(p => p.h)).toEqual(['women-maroon-zip-neck-sweatshirt', 'unisex-black-zip-neck-sweatshirt'])
  })
  it('Bottom Wear never shows sweatshirts or hoodies', () => {
    const bt = { kind: 'coll', label: 'Bottom Wear', match: 'shop-all-bottoms-old', codes: {} } as unknown as Parameters<typeof pick>[0]
    const pant = sw('women-black-cotton-pant', 'Women Black Cotton Pant', 'sdcp', 'Women Cotton Pant')
    expect(pick(bt, [winter[0], pant], 10, 'women').map(p => p.h)).toEqual(['women-black-cotton-pant'])
  })
  it('two style codes with the same product name show once, first in rank wins', () => {
    const t0 = { kind: 'coll', label: 'Top Wear', match: 'women-shop-all', codes: {} } as unknown as Parameters<typeof pick>[0]
    const list = [
      sw('women-brown-wide-leg-pant', 'Women Dark Brown Wide Leg Pant', 'sdbwlp', 'Women Wide Leg Pant'),
      sw('women-grey-wide-leg-pant', 'Women Cement Grey Wide Leg Pant', 'sdbwp', 'Women Wide Leg Pant'),
      sw('women-mint-wide-leg-pant', 'Women Mint Green Wide Leg Pant', 'sdwlp', 'Women Wide Leg Pant'),
      sw('women-black-cotton-pant', 'Women Black Cotton Pant', 'sdcp', 'Women Cotton Pant'),
    ]
    expect(pick(t0, list, 2, 'women').map(p => p.h)).toEqual(['women-brown-wide-leg-pant', 'women-black-cotton-pant'])
  })
})
