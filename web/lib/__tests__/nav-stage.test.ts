import {
  emptyStage, isEmpty, pendingCount, stagedRows, canDrop, parentOf, subOf,
  nudge, reparent, filterRows, newTempId, isTemp,
} from '../nav-stage'
import type { NavKind, NavRow } from '../nav-entries'

const row = (id: string, kind: NavKind, title = id): NavRow => ({
  id, kind, title, depth: 0, index: 0, span: 1,
  url: '', badge: '', imageRef: '', content: '', openByDefault: false,
  disabled: false, badgeBg: '#06c167', badgeFg: '#ffffff',
})

// SHOP WOMEN > All Tops > two items, then SHOP MEN > All Shirts > one item.
const live: NavRow[] = [
  row('pW', 'category_parent', 'SHOP WOMEN'),
  row('sTops', 'category_sub', 'All Tops'),
  row('i1', 'category_item', 'Kurta'),
  row('i2', 'category_item', 'Dress'),
  row('pM', 'category_parent', 'SHOP MEN'),
  row('sShirts', 'category_sub', 'All Shirts'),
  row('i3', 'category_item', 'Shirt'),
]
const base = stagedRows(live, emptyStage())

describe('nav stage', () => {
  it('derives depth and span from the flat order', () => {
    expect(base.map(r => r.depth)).toEqual([0, 1, 2, 2, 0, 1, 2])
    expect(base.find(r => r.id === 'pW')!.span).toBe(4)
    expect(base.find(r => r.id === 'sTops')!.span).toBe(3)
    expect(base.find(r => r.id === 'i1')!.span).toBe(1)
  })

  it('counts and clears pending work', () => {
    expect(isEmpty(emptyStage())).toBe(true)
    const s = { ...emptyStage(), edits: { i1: { title: 'X' } }, removes: ['i2'] }
    expect(isEmpty(s)).toBe(false)
    expect(pendingCount(s)).toBe(2)
  })

  it('applies an edit without touching the theme copy', () => {
    const out = stagedRows(live, { ...emptyStage(), edits: { i1: { title: 'Renamed' } } })
    expect(out.find(r => r.id === 'i1')!.title).toBe('Renamed')
    expect(live.find(r => r.id === 'i1')!.title).toBe('Kurta')
  })

  it('a staged remove takes the rows it owns with it', () => {
    const out = stagedRows(live, { ...emptyStage(), removes: ['sTops'] })
    expect(out.map(r => r.id)).toEqual(['pW', 'pM', 'sShirts', 'i3'])
  })

  it('a staged add lands inside its parent', () => {
    const tempId = newTempId()
    expect(isTemp(tempId)).toBe(true)
    const out = stagedRows(live, {
      ...emptyStage(),
      adds: [{ tempId, kind: 'category_sub', title: 'All Bottoms', parentId: 'pW' }],
    })
    expect(out.map(r => r.id)).toEqual(['pW', 'sTops', 'i1', 'i2', tempId, 'pM', 'sShirts', 'i3'])
    expect(out.find(r => r.id === tempId)!.depth).toBe(1)
  })

  // The bug this replaces: with a staged order present, an add was appended to the end of the
  // menu rather than placed inside its parent.
  it('a staged add still lands inside its parent when the order has been changed', () => {
    const tempId = newTempId()
    const out = stagedRows(live, {
      ...emptyStage(),
      order: ['pM', 'sShirts', 'i3', 'pW', 'sTops', 'i1', 'i2'],
      adds: [{ tempId, kind: 'category_item', title: 'Blouse', parentId: 'sTops' }],
    })
    expect(out.map(r => r.id)).toEqual(['pM', 'sShirts', 'i3', 'pW', 'sTops', 'i1', 'i2', tempId])
    expect(out.find(r => r.id === tempId)!.depth).toBe(2)
  })

  // A drag made while the add was still mis-placed persisted the wrong spot into the order.
  it('an add that the staged order has stranded elsewhere is pulled back under its parent', () => {
    const tempId = newTempId()
    const out = stagedRows(live, {
      ...emptyStage(),
      order: ['pW', 'sTops', 'i1', 'i2', 'pM', 'sShirts', 'i3', tempId],
      adds: [{ tempId, kind: 'category_item', title: 'Blouse', parentId: 'sTops' }],
    })
    expect(out.map(r => r.id)).toEqual(['pW', 'sTops', 'i1', 'i2', tempId, 'pM', 'sShirts', 'i3'])
  })

  it('an add the user deliberately moved among its siblings stays put', () => {
    const tempId = newTempId()
    const out = stagedRows(live, {
      ...emptyStage(),
      order: ['pW', 'sTops', tempId, 'i1', 'i2', 'pM', 'sShirts', 'i3'],
      adds: [{ tempId, kind: 'category_item', title: 'Blouse', parentId: 'sTops' }],
    })
    expect(out.map(r => r.id)).toEqual(['pW', 'sTops', tempId, 'i1', 'i2', 'pM', 'sShirts', 'i3'])
  })

  it('two adds into the same parent keep their order', () => {
    const a = newTempId(), b = newTempId()
    const out = stagedRows(live, {
      ...emptyStage(),
      adds: [
        { tempId: a, kind: 'category_item', title: 'A', parentId: 'sTops' },
        { tempId: b, kind: 'category_item', title: 'B', parentId: 'sTops' },
      ],
    })
    expect(out.map(r => r.id)).toEqual(['pW', 'sTops', 'i1', 'i2', a, b, 'pM', 'sShirts', 'i3'])
  })

  it('knows which parent and sub a row belongs to', () => {
    expect(parentOf(base, 'i1')).toBe('pW')
    expect(parentOf(base, 'i3')).toBe('pM')
    expect(subOf(base, 'i1')).toBe('sTops')
    expect(subOf(base, 'i3')).toBe('sShirts')
  })

  // The bug this replaces: two subs under different parents are both depth 1, so the old
  // depth-only rule let a drag move a whole sub into the other parent silently.
  it('refuses a drag that would cross a parent, and allows one within', () => {
    expect(canDrop(base, 'sTops', 'sShirts')).toBe(false)
    expect(canDrop(base, 'i1', 'i3')).toBe(false)
    expect(canDrop(base, 'i1', 'i2')).toBe(true)
    expect(canDrop(base, 'pW', 'pM')).toBe(true)
  })

  it('nudges within siblings and stops at the boundary', () => {
    expect(nudge(base, 'i1', 'down')).toEqual(['pW', 'sTops', 'i2', 'i1', 'pM', 'sShirts', 'i3'])
    expect(nudge(base, 'i1', 'up')).toBeNull()
    expect(nudge(base, 'i2', 'down')).toBeNull()
  })

  it('re-parents deliberately, carrying children, and never into itself', () => {
    expect(reparent(base, 'sTops', 'pM')).toEqual(['pW', 'pM', 'sShirts', 'i3', 'sTops', 'i1', 'i2'])
    expect(reparent(base, 'pW', 'sTops')).toBeNull()
  })

  it('a search keeps the ancestors of every hit', () => {
    expect(filterRows(base, 'kurta').map(r => r.id)).toEqual(['pW', 'sTops', 'i1'])
    expect(filterRows(base, '').length).toBe(base.length)
    expect(filterRows(base, 'zzz')).toEqual([])
  })
})
