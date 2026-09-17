import { canonicalFamilyOrder, familyCodeFromTags, productGid, type FamilyMember } from '../family-variants'

const m = (id: string, createdAt: string, list: string[] = []): FamilyMember => ({ id, createdAt, status: 'ACTIVE', list })

describe('familyCodeFromTags', () => {
  it('picks the SD/SM/SU style code and ignores everything else', () => {
    expect(familyCodeFromTags(['Women', 'Cotton', ' SDCP ', 'Kurta'])).toBe('SDCP')
    expect(familyCodeFromTags(['SMANJ', 'Men'])).toBe('SMANJ')
    expect(familyCodeFromTags(['sdcp', 'SD', 'Pants'])).toBeNull()
  })
})

describe('canonicalFamilyOrder', () => {
  it('keeps the hand-arranged order of the fullest list and appends newcomers by creation date', () => {
    const order = canonicalFamilyOrder([
      m('white', '2020-01-01', ['white', 'black', 'navy']),
      m('black', '2020-01-02', ['white', 'black', 'navy']),
      m('navy', '2020-01-03', ['white', 'black']),          // stale sibling
      m('wine', '2021-06-01', []),                         // brand new
      m('beige', '2021-01-01', ['beige']),                 // orphan pointing at itself
    ])
    expect(order).toEqual(['white', 'black', 'navy', 'beige', 'wine'])
  })

  it('drops products that left the family and de-duplicates', () => {
    const order = canonicalFamilyOrder([
      m('a', '2020-01-01', ['deleted', 'a', 'b', 'a']),
      m('b', '2020-01-02', ['a']),
    ])
    expect(order).toEqual(['a', 'b'])
  })

  it('breaks a length tie in favour of the older product', () => {
    const order = canonicalFamilyOrder([
      m('newer', '2021-01-01', ['newer', 'older']),
      m('older', '2020-01-01', ['older', 'newer']),
    ])
    expect(order).toEqual(['older', 'newer'])
  })

  it('appends newcomers in the preferred (sheet) order before falling back to creation date', () => {
    // Concurrent uploads finish out of row order — createdAt would put "salmon" first.
    const order = canonicalFamilyOrder([
      m('salmon', '2026-09-01T21:43:10Z'),
      m('black', '2026-09-01T21:43:10.5Z'),
      m('white', '2026-09-01T21:43:11Z'),
      m('late', '2026-09-01T21:50:00Z'),
    ], ['black', 'white', 'salmon'])
    expect(order).toEqual(['black', 'white', 'salmon', 'late'])
  })

  it('accepts numeric ids or gids for the preferred list', () => {
    expect(productGid('9513288892662')).toBe('gid://shopify/Product/9513288892662')
    expect(productGid('gid://shopify/Product/1')).toBe('gid://shopify/Product/1')
  })

  it('is idempotent once every member carries the canonical list', () => {
    const members = [m('x', '2020-01-01', ['y', 'x']), m('y', '2020-01-02', ['y', 'x'])]
    const first = canonicalFamilyOrder(members)
    const again = canonicalFamilyOrder(members.map(mm => ({ ...mm, list: first })))
    expect(again).toEqual(first)
  })
})
