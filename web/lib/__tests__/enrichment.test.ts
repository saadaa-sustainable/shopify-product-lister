import { productTypeFromTitle, subCategoryRule, suggestTags } from '../enrichment'

// The only sub-categories the merchandising sheet allows.
const SUB_CATEGORIES = [
  'Kurta', 'Top', 'Shirt', 'T-Shirt', 'Pant', 'Shorts', 'Coord set',
  'Tote Bag', 'Dress', 'Winter wear', 'Jacket', 'Manifestation Diary',
]

describe('productTypeFromTitle', () => {
  it('strips a single-word colour', () => {
    expect(productTypeFromTitle('Men Black Cotton Pant')).toBe('Men Cotton Pant')
  })

  it('strips a two-word shade whole', () => {
    expect(productTypeFromTitle('Women Salmon Pink Airy Linen Short Kurta'))
      .toBe('Women Airy Linen Short Kurta')
    expect(productTypeFromTitle('Women Sky Blue Airy Linen V-Neck Short Kurta'))
      .toBe('Women Airy Linen V-Neck Short Kurta')
  })

  it('strips adjacent colours without eating the separator', () => {
    expect(productTypeFromTitle('Women Black White Shirt')).toBe('Women Shirt')
  })

  it('leaves a colour that is only a substring of another word', () => {
    expect(productTypeFromTitle('Women Tan Top')).toBe('Women Top')
    expect(productTypeFromTitle('Women Cotton Tank Top')).toBe('Women Cotton Tank Top')
  })

  it('returns empty for a blank title', () => {
    expect(productTypeFromTitle('   ')).toBe('')
  })
})

describe('subCategoryRule', () => {
  it.each([
    ['Women Black Airy Linen V-Neck Short Kurta', 'Kurta'],
    ['Women Airy Linen Shorts', 'Shorts'],
    ['Women White Linen Short Dress', 'Dress'],
    ['Unisex Round Neck Sweatshirts', 'Winter wear'],
    ['Men Flat Knit Round Neck T-shirt', 'T-Shirt'],
    ['Men Polo T-shirts', 'T-Shirt'],
    ['Men Better Cotton Full Sleeve Shirt', 'Shirt'],
    ['Women Cotton Camisole Top', 'Top'],
    ['Women Better Cotton Crop Shirt', 'Shirt'],
    ['Women Viscose Palazzo Pants', 'Pant'],
    ['Men Airy Linen Nehru Jacket', 'Jacket'],
    ['Women Linen Blend Waist Coat', 'Jacket'],
    ['TOTE BAGS', 'Tote Bag'],
    ['Co-ords', 'Coord set'],
  ])('%s -> %s', (title, expected) => {
    expect(subCategoryRule(title)).toBe(expected)
  })

  it('never invents a sub-category outside the sheet', () => {
    const titles = [
      'Women Black Airy Linen V-Neck Short Kurta',
      'Women Airy Linen Flared Dress',
      'Men Cotton Pants',
      'Unisex Pullover Fleece Hoodies',
    ]
    for (const t of titles) {
      const sub = subCategoryRule(t)
      expect(SUB_CATEGORIES).toContain(sub)
      // The Shopify-taxonomy names must not leak into the tag set.
      expect(suggestTags(t, '')).not.toContain('Tunics')
    }
  })
})

describe('suggestTags', () => {
  const tags = suggestTags(
    'Women White Airy Linen Flared Dress',
    'SDAFD',
    undefined,
    'Flared Fit',
  )

  it('classifies a dress as topwear', () => {
    expect(tags).toContain('Women Topwear')
  })

  it('adds the gender + sub-category pair', () => {
    expect(tags).toContain('Women Dress')
    expect(tags).toContain('Dress')
  })

  it('keeps the fabric, colour and fit conventions', () => {
    expect(tags).toEqual(expect.arrayContaining([
      'Fabric - Airy Linen', 'ALI', 'White', 'Fit - Flared Fit', 'FLR', 'Dress', 'Women',
    ]))
  })

  it('preserves the tag prefix from the sheet', () => {
    expect(tags).toContain('SDAFD')
  })
})
