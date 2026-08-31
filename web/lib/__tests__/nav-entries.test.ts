import {
  parseEntries, upsertEntry, removeEntry, isLive, groupFor, labelFromCollection, type NavEntry,
} from '../nav-entries'

const entry = (over: Partial<NavEntry> = {}): NavEntry => ({
  id: 'e1', group: 'women-all-tops', label: 'Better Cotton Everyday Shirt',
  handle: 'women-better-cotton-everyday-shirt', image: '', badge: 'NEW', hidden: true, ...over,
})

describe('parseEntries', () => {
  it('reads a stored list back', () => {
    expect(parseEntries(JSON.stringify([entry()]))).toEqual([entry()])
  })
  it('treats absent, empty and malformed metafields as no entries', () => {
    expect(parseEntries(null)).toEqual([])
    expect(parseEntries('')).toEqual([])
    expect(parseEntries('{not json')).toEqual([])
    expect(parseEntries('{"group":"men"}')).toEqual([])   // an object, not a list
  })
  it('drops rows that could not render — no id, or a group the theme has no hook for', () => {
    const raw = JSON.stringify([entry(), { ...entry({ id: 'e2' }), group: 'nowhere' }, { label: 'no id' }])
    expect(parseEntries(raw).map(e => e.id)).toEqual(['e1'])
  })
  it('defaults hidden to true, so a half-written row can never show on the storefront', () => {
    expect(parseEntries('[{"id":"x","group":"men"}]')[0].hidden).toBe(true)
    expect(parseEntries('[{"id":"x","group":"men","hidden":false}]')[0].hidden).toBe(false)
  })
})

describe('isLive', () => {
  it('needs both an unhide and an avatar', () => {
    expect(isLive(entry())).toBe(false)                                        // hidden, no image
    expect(isLive(entry({ hidden: false }))).toBe(false)                       // no image
    expect(isLive(entry({ image: 'https://cdn/x.webp' }))).toBe(false)         // still hidden
    expect(isLive(entry({ hidden: false, image: 'https://cdn/x.webp' }))).toBe(true)
  })
})

describe('upsertEntry / removeEntry', () => {
  it('replaces in place and appends new ones', () => {
    const list = [entry(), entry({ id: 'e2', label: 'Casual Pant' })]
    const edited = upsertEntry(list, entry({ id: 'e2', label: 'Casual Pants', hidden: false }))
    expect(edited).toHaveLength(2)
    expect(edited[1].label).toBe('Casual Pants')
    expect(upsertEntry(edited, entry({ id: 'e3' }))).toHaveLength(3)
    expect(removeEntry(edited, 'e1').map(e => e.id)).toEqual(['e2'])
  })
})

describe('groupFor', () => {
  it('routes by the gender and part the products are tagged with', () => {
    expect(groupFor('women', 'top')).toBe('women-all-tops')
    expect(groupFor('women', 'bottom')).toBe('women-all-bottoms')
    expect(groupFor('men', 'top')).toBe('men')       // Shop Men is one flat list
    expect(groupFor('men', 'bottom')).toBe('men')
  })
})

describe('labelFromCollection', () => {
  it('drops the leading gender the drawer group already implies', () => {
    expect(labelFromCollection('Women Better Cotton Everyday Shirt')).toBe('Better Cotton Everyday Shirt')
    expect(labelFromCollection("Men's Classic Cotton Chinos")).toBe('Classic Cotton Chinos')
    expect(labelFromCollection('Airy Linen Wide Leg Pant')).toBe('Airy Linen Wide Leg Pant')
  })
})
