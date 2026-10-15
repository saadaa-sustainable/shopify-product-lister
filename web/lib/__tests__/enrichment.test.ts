import {
  fitTags,
  fabricTags,
  masterCategoryCode,
  masterCategoryTag,
  productTypeFromTitle,
  subCategoryRule,
  suggestTags,
} from '../enrichment'
import { buildTaxonomyIndex } from '../taxonomy-index'
import { pickTaxonomyNode } from '../taxonomy-pick'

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

  it('strips shade words the old list missed (SMFHK 2026-09-22)', () => {
    expect(productTypeFromTitle('Men Dark Brown Flowy Linen Half Sleeve Kurta'))
      .toBe('Men Flowy Linen Half Sleeve Kurta')
    expect(productTypeFromTitle('Men Germen Grey Flowy Linen Half Sleeve Kurta'))
      .toBe('Men Flowy Linen Half Sleeve Kurta')
    expect(productTypeFromTitle('Women Mocha Mousse Cotton Pant')).toBe('Women Cotton Pant')
  })

  it("strips the row's own colour name even when no list knows it", () => {
    expect(productTypeFromTitle('Women Saffron Dusk Airy Linen Shirt', 'Saffron Dusk'))
      .toBe('Women Airy Linen Shirt')
  })
})

describe('pickTaxonomyNode', () => {
  const kids = { id: 'k', name: 'Tunics', fullName: "Apparel & Accessories > Clothing > Baby & Children's Clothing > Baby & Children's Tops > Tunics" }
  const adult = { id: 'a', name: 'Kurtas & Kurta Sets', fullName: 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing > Kurtas & Kurta Sets' }

  it('never picks a Baby & Children category', () => {
    expect(pickTaxonomyNode([kids, adult], 'Tunics')?.id).toBe('a')
    expect(pickTaxonomyNode([kids], 'Tunics')).toBeNull()
  })

  it('skips non-clothing and activewear T-Shirts', () => {
    const fan = { id: 'f', name: 'T-Shirts', fullName: 'Arts & Entertainment > Hobbies & Creative Arts > Collectibles > Sports Collectibles > Sports Fan Accessories > T-Shirts' }
    const sport = { id: 's', name: 'T-Shirts', fullName: 'Apparel & Accessories > Clothing > Activewear > Activewear Tops > T-Shirts' }
    const tee = { id: 't', name: 'T-Shirts', fullName: 'Apparel & Accessories > Clothing > Clothing Tops > T-Shirts' }
    expect(pickTaxonomyNode([fan, sport, tee], 'T-shirts')?.id).toBe('t')
  })

  it('prefers an exact name match', () => {
    const other = { id: 'o', name: 'Kurtas', fullName: 'X > Kurtas' }
    expect(pickTaxonomyNode([other, adult], 'Kurtas & Kurta Sets')?.id).toBe('a')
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

  it('files a dress under its own master category', () => {
    expect(tags).toContain('Women Dress')
    expect(tags).not.toContain('Women Topwear')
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


describe('fabric axis', () => {
  it.each([
    ['Women Airy Linen Shirt', 'Fabric - Airy Linen', 'ALI'],
    ['Women Better Cotton Top', 'Fabric - Better Cotton', 'BCO'],
    ['Men Flat Knit Polo', 'Fabric - Flatknit', 'FKN'],
    ['Unisex Knitwear Sweater', 'Fabric - Knitwear', 'KNI'],
    ['Women Tencel Spandex Pant', 'Fabric - Tencel Spandex', 'TSP'],
    ['Men Denim Shirt', 'Fabric - Denim', 'DEN'],
    ['Men SAADAA Twill Pant', 'Fabric - SAADAA Twill', 'STW'],
  ])('%s -> %s / %s', (title, label, code) => {
    expect(fabricTags(title)).toEqual(expect.arrayContaining([label, code]))
  })

  it('prefers Better Cotton over plain Cotton', () => {
    expect(fabricTags('Women Better Cotton Peplum Top')).not.toContain('COT')
  })

  it('prefers Flatknit over Knitwear', () => {
    expect(fabricTags('Men Flat Knit Polo')).not.toContain('KNI')
  })
})

describe('size focused axis', () => {
  it('uses the sheet code for oversized', () => {
    expect(fitTags('Oversized Fit')).toEqual(['Fit - Oversized Fit', 'OVS'])
  })

  it('supports tapered', () => {
    expect(fitTags('Tapered Fit')).toEqual(['Fit - Tapered Fit', 'TPR'])
  })

  it('returns every match, not just the first', () => {
    const tags = fitTags('Straight Fit', 'Women Plus Size Straight Fit Formal Pant')
    expect(tags).toEqual(expect.arrayContaining(['Fit - Straight Fit', 'STR', 'Plus Size', 'PLS']))
  })

  it('reads body shape and size bands from the title', () => {
    expect(fitTags('', 'Women Petite Cotton Pant')).toEqual(['Petite', 'PET'])
    expect(fitTags('', 'Women Hourglass Dress')).toEqual(['Hourglass', 'HGL'])
  })

  it('does not read "Pear" out of "Pearl"', () => {
    expect(fitTags('', 'Women Pearl White Top')).toEqual([])
  })
})

describe('master category axis', () => {
  it.each([
    ['Women Airy Linen Flared Dress', 'Women Dress'],
    ['Women Airy Linen Nehru Jacket', 'Women Topwear'],
    ['Women Viscose Palazzo Pants', 'Women Bottomwear'],
    ['Men Cotton Shorts', 'Men Bottomwear'],
    ['Men Better Cotton Full Sleeve Shirt', 'Men Topwear'],
  ])('%s -> %s', (title, expected) => {
    const gender = title.startsWith('Men') ? 'Men' : 'Women'
    expect(masterCategoryTag(gender, subCategoryRule(title))).toBe(expected)
  })

  it('files accessories without a gender', () => {
    expect(masterCategoryTag('Women', subCategoryRule('TOTE BAGS'))).toBe('Saadaa Accessories')
    expect(masterCategoryTag('', subCategoryRule('Manifestation Diary'))).toBe('Saadaa Accessories')
  })

  it('files unisex under its own master category', () => {
    expect(masterCategoryTag('Unisex', subCategoryRule('Unisex Round Neck Sweatshirts'))).toBe('Unisex')
  })

  it('gives a dress its own master category, not topwear', () => {
    expect(suggestTags('Women Airy Linen Flared Dress', '')).toContain('Women Dress')
  })
})


describe('axis abbreviations', () => {
  it('tags the sub-category code alongside its label', () => {
    const tags = suggestTags('Women Black Airy Linen V-Neck Short Kurta', 'SDAVSK')
    expect(tags).toEqual(expect.arrayContaining(['Kurta', 'KUR']))
  })

  it.each([
    ['Women', 'Women Airy Linen Shirt', 'WTW'],
    ['Women', 'Women Viscose Palazzo Pants', 'WBW'],
    ['Men', 'Men Better Cotton Full Sleeve Shirt', 'MTW'],
    ['Men', 'Men Cotton Shorts', 'MBW'],
    ['Unisex', 'Unisex Round Neck Sweatshirts', 'SU'],
    ['Women', 'TOTE BAGS', 'ACS'],
  ])('%s / %s -> %s', (gender, title, code) => {
    expect(masterCategoryCode(gender, subCategoryRule(title))).toBe(code)
  })

  it('emits all four axis codes for a fully described product', () => {
    const tags = suggestTags('Women White Airy Linen Flared Dress', 'SDAFD', undefined, 'Flared Fit')
    expect(tags).toEqual(expect.arrayContaining(['WD', 'DRS', 'ALI', 'FLR']))
  })
})

describe('tagging against the shared master', () => {
  const full = buildTaxonomyIndex([
    { kind: 'master_category', label: 'Women Topwear', code: 'WTW', is_active: true },
    { kind: 'sub_category', label: 'Kurta', code: 'KUR', is_active: true },
    { kind: 'fabric', label: 'Airy Linen', code: 'ALI', is_active: true },
    { kind: 'fit', label: 'Regular Fit', code: 'RGL', is_active: true },
  ])

  const title = 'Women Black Airy Linen V-Neck Short Kurta'

  it('tags the master values that are active', () => {
    const tags = suggestTags(title, '', undefined, 'Regular Fit', full)
    expect(tags).toEqual(expect.arrayContaining([
      'Women Topwear', 'WTW', 'Kurta', 'KUR', 'Fabric - Airy Linen', 'ALI', 'Fit - Regular Fit', 'RGL',
    ]))
  })

  it('drops a value retired in the master', () => {
    const retired = buildTaxonomyIndex([
      { kind: 'master_category', label: 'Women Topwear', code: 'WTW', is_active: true },
      { kind: 'sub_category', label: 'Kurta', code: 'KUR', is_active: false },
      { kind: 'fabric', label: 'Airy Linen', code: 'ALI', is_active: true },
    ])
    const tags = suggestTags(title, '', undefined, '', retired)
    expect(tags).not.toContain('Kurta')
    expect(tags).not.toContain('KUR')
    // the gendered pair is derived from it, so it must go too
    expect(tags).not.toContain('Women Kurta')
    expect(tags).toContain('Fabric - Airy Linen')
  })

  it("uses the master's code when it differs from the built-in one", () => {
    const renamed = buildTaxonomyIndex([
      { kind: 'sub_category', label: 'Kurta', code: 'KRT', is_active: true },
    ])
    const tags = suggestTags(title, '', undefined, '', renamed)
    expect(tags).toContain('KRT')
    expect(tags).not.toContain('KUR')
  })

  it('picks up a master value that has no regex of its own', () => {
    const added = buildTaxonomyIndex([
      { kind: 'fabric', label: 'Corduroy', code: 'COR', is_active: true },
    ])
    const tags = suggestTags('Women Corduroy Pant', '', undefined, '', added)
    expect(tags).toEqual(expect.arrayContaining(['Fabric - Corduroy', 'COR']))
  })

  it('falls back to the built-in tables when the master is unavailable', () => {
    const tags = suggestTags(title, '', undefined, 'Regular Fit', undefined)
    expect(tags).toEqual(expect.arrayContaining(['Kurta', 'KUR', 'ALI', 'RGL']))
  })
})
