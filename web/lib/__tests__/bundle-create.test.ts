import { categoryOf, colourOf, familyHandle, genderOf, isBundleParent, majority, tagsFor } from '../bundle-create'

// These rules produced the 26 live bundles, so the tests pin the real output.
describe('categoryOf', () => {
  it('reads gender and wear from the title', () => {
    expect(categoryOf('Pick Any 5 Women Viscose Palazzo Pant')).toBe('Women Bottomwear')
    expect(categoryOf('Pick Any 5 Women V-Neck Sleeveless Top')).toBe('Women Topwear')
    expect(categoryOf('Pick Any 5 Men Short Kurta')).toBe('Men Topwear')
    expect(categoryOf('Pick Any 6 Men Round Neck T-shirt')).toBe('Men Topwear')
  })

  it('keeps a short kurta as topwear despite the word "short"', () => {
    expect(categoryOf('Pick Any 5 Women Airy Linen Short Kurta')).toBe('Women Topwear')
    expect(categoryOf('Pick Any 5 Women Airy Linen Split Neck Short Kurta')).toBe('Women Topwear')
  })

  it('does not read "women" as "men"', () => {
    expect(categoryOf('Pick Any 5 Women Oversized T-shirt')).toBe('Women Topwear')
  })
})

describe('tagsFor', () => {
  it('matches the newest live combo exactly', () => {
    expect(tagsFor(5, 'Women Topwear')).toEqual([
      'pick any 5 page',
      'pick any 5 color size combo',
      'more pick any 5 combos',
      'pick any 5 women topwear',
    ])
  })

  it('omits the category tag when there is no category', () => {
    expect(tagsFor(6, '  ')).toEqual([
      'pick any 6 page',
      'pick any 6 color size combo',
      'more pick any 6 combos',
    ])
  })
})

describe('familyHandle', () => {
  it('is readable, so the admin chip is not a random id', () => {
    expect(familyHandle(5, 'SDCP')).toBe('pick-any-5-sdcp')
  })

  it('disambiguates a gendered split sharing one style code', () => {
    expect(familyHandle(6, 'SUOST', 'Men')).toBe('pick-any-6-suost-men')
    expect(familyHandle(6, 'SUOST', 'Women')).toBe('pick-any-6-suost-women')
  })
})

describe('genderOf', () => {
  it('prefers Women, the more specific match', () => {
    expect(genderOf('Pick Any 5 Women Oversized T-shirt')).toBe('Women')
    expect(genderOf('Pick Any 5 Men Oversized T-shirt')).toBe('Men')
    expect(genderOf('Pick Any 5 Unisex Oversized T-shirt')).toBe('')
  })
})

describe('isBundleParent', () => {
  it('spots a Pick Any template, so a bundle never contains a bundle', () => {
    expect(isBundleParent('pick-any-5-color-size')).toBe(true)
    expect(isBundleParent('color-size-combo')).toBe(true)
    expect(isBundleParent('')).toBe(false)
    expect(isBundleParent(null)).toBe(false)
  })
})

describe('colourOf', () => {
  it('subtracts the type from the title', () => {
    expect(colourOf('Women Maroon Airy Linen V-Neck Short Kurta', 'Women Airy Linen V-Neck Short Kurta')).toBe('Maroon')
    expect(colourOf('Women German Grey  Airy Linen Shorts', 'Women Airy Linen Shorts')).toBe('German Grey')
  })

  it('falls back to the title rather than going blank', () => {
    expect(colourOf('Women Maroon Kurta', null)).toBe('Maroon Kurta')
  })
})

describe('majority', () => {
  it('lets the family decide, not whichever product sorts first', () => {
    expect(majority(['A', 'B', 'B', 'B'])).toBe('B')
  })

  it('ignores blanks and returns null when nothing is on file', () => {
    expect(majority(['', null, undefined, '  '])).toBeNull()
    expect(majority([])).toBeNull()
  })
})
