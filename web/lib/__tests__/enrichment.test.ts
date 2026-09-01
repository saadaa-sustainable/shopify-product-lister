import { productTypeFromTitle, suggestTags } from '../enrichment'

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

describe('categoryRule ordering', () => {
  it('reads "Short Kurta" as a kurta, not shorts', () => {
    const tags = suggestTags('Women Black Airy Linen V-Neck Short Kurta', 'SDAVSK')
    expect(tags).toContain('Tunics')
    expect(tags).not.toContain('Shorts')
  })

  it('still recognises actual shorts', () => {
    expect(suggestTags('Women Airy Linen Shorts', '')).toContain('Shorts')
  })

  it('reads "Short Dress" as a dress', () => {
    expect(suggestTags('Women White Linen Short Dress', '')).toContain('Dresses')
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

  it('adds the gender + singular category pair', () => {
    expect(tags).toContain('Women Dress')
  })

  it('keeps the fabric, colour and fit conventions', () => {
    expect(tags).toEqual(expect.arrayContaining([
      'Fabric - Airy Linen', 'ALI', 'White', 'Fit - Flared Fit', 'FLR', 'Dresses', 'Women',
    ]))
  })

  it('preserves the tag prefix from the sheet', () => {
    expect(tags).toContain('SDAFD')
  })
})
