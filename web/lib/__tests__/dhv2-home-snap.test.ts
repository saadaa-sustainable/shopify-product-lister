import { diffLists, sectionSettings, type Card } from '../dhv2-home-snap'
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
