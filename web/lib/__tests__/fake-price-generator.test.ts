import { buildSnippets, FakePriceRow } from '../fake-price-generator'

const titleRows: FakePriceRow[] = [
  { kind: 'title', category: 'WOMEN', name: 'Airy Linen Pant',   basePricePaise: 69900, mrpPaise: 79900 },
  { kind: 'title', category: 'MEN',   name: 'Cotton Shirt',       basePricePaise: 129900, mrpPaise: 149900 },
  { kind: 'title', category: 'UNISEX', name: 'Tote Bag',          basePricePaise: 49900, mrpPaise: 99900 },
]

const tagRows: FakePriceRow[] = [
  { kind: 'tag', tag: 'SURNS', basePricePaise: 89900, mrpPaise: 99900 },
  { kind: 'tag', tag: 'SUZNS', basePricePaise: 129900, mrpPaise: 149900 },
]

const mixed: FakePriceRow[] = [...titleRows, ...tagRows]

describe('productMappingsLiquid', () => {
  it('contains WOMEN|AIRY LINEN PANT|79900|69900', () => {
    const { productMappingsLiquid } = buildSnippets(mixed)
    expect(productMappingsLiquid).toContain('WOMEN|AIRY LINEN PANT|79900|69900')
  })

  it('uses upcase for name', () => {
    const { productMappingsLiquid } = buildSnippets(titleRows)
    expect(productMappingsLiquid).toContain('COTTON SHIRT')
  })

  it('splits on semicolon', () => {
    const { productMappingsLiquid } = buildSnippets(titleRows)
    expect(productMappingsLiquid).toContain('| split: ";"')
  })

  it('is empty string split when no title rows', () => {
    const { productMappingsLiquid } = buildSnippets(tagRows)
    expect(productMappingsLiquid).toContain('""')
  })
})

describe('tagOverrideLiquid', () => {
  it('contains SURNS override block', () => {
    const { tagOverrideLiquid } = buildSnippets(mixed)
    expect(tagOverrideLiquid).toContain("contains 'SURNS'")
    expect(tagOverrideLiquid).toContain('override_price_cents   = 89900')
    expect(tagOverrideLiquid).toContain('override_compare_cents = 99900')
  })

  it('uses if for first, elsif for subsequent', () => {
    const { tagOverrideLiquid } = buildSnippets(tagRows)
    expect(tagOverrideLiquid).toMatch(/\{%-\s+if product\.tags contains/)
    expect(tagOverrideLiquid).toMatch(/\{%-\s+elsif product\.tags contains/)
  })

  it('wraps in matched_selling_price == 0 guard', () => {
    const { tagOverrideLiquid } = buildSnippets(mixed)
    expect(tagOverrideLiquid).toContain('matched_selling_price == 0')
  })

  it('is comment when no tag rows', () => {
    const { tagOverrideLiquid } = buildSnippets(titleRows)
    expect(tagOverrideLiquid).toContain('no tag overrides')
  })
})

describe('sidecartJs', () => {
  it('discount percentage is correct', () => {
    // (79900-69900)/79900 = 12.5% → rounds to 13%
    const { sidecartJs } = buildSnippets(titleRows)
    expect(sidecartJs).toContain("discount: '13%'")
  })

  it('UNISEX category maps to Unisex', () => {
    const { sidecartJs } = buildSnippets(titleRows)
    expect(sidecartJs).toContain("category: 'Unisex'")
  })

  it('excludes tag rows (no name for sidecart)', () => {
    const { sidecartJs } = buildSnippets(tagRows)
    expect(sidecartJs).toContain('discountedProductData = []')
  })
})

describe('fittoraJs', () => {
  it('contains lowercase keyword', () => {
    const { fittoraJs } = buildSnippets(titleRows)
    expect(fittoraJs).toContain("keyword: 'airy linen pant'")
  })

  it('mrp and prelaunch are in rupees (not paise)', () => {
    const { fittoraJs } = buildSnippets(titleRows)
    expect(fittoraJs).toContain('mrp: 799')
    expect(fittoraJs).toContain('prelaunch: 699')
  })
})
