import { styleTagOf, groupByTag, NO_TAG } from '../prelaunch'

describe('styleTagOf', () => {
  it('picks the style code out of a real tag list', () => {
    expect(styleTagOf(['2026', 'Women', 'Fit - Regular Fit', 'SDCMS', 'Shirts'])).toBe('SDCMS')
    expect(styleTagOf(['smchs'])).toBe('SMCHS')
  })
  it('ignores lookalikes and returns null when there is none', () => {
    expect(styleTagOf(['Women', 'RGL', 'BCO'])).toBeNull()
    expect(styleTagOf(['SX123'])).toBeNull()      // second letter must be D/M/U
    expect(styleTagOf(['SD'])).toBeNull()         // too short
    expect(styleTagOf(['SDABCDEFG'])).toBeNull()  // too long
  })
})

describe('groupByTag', () => {
  it('groups alphabetically and pins the untagged bucket last', () => {
    const groups = groupByTag([
      { styleTag: 'SMCHS', id: 1 },
      { styleTag: null, id: 2 },
      { styleTag: 'SDCES', id: 3 },
      { styleTag: 'SMCHS', id: 4 },
    ])
    expect(groups.map(g => g.tag)).toEqual(['SDCES', 'SMCHS', NO_TAG])
    expect(groups[1].products.map(p => p.id)).toEqual([1, 4])
  })
})
