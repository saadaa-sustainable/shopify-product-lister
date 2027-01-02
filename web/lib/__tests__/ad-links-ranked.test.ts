import {
  buildLink, describeLink, findLink, GROUPED_PAGES, groupOfPage, leadsLinkedBlock, pageCodes, placeCategoryPage, placeShopAll, ranksLinkedProduct,
  shopAllHides, visitsQuery, type StoreProduct,
} from '@/lib/ad-links'

// Category pages and Shop All (2 Jan 2027). Fixtures follow the live theme and the live products of that day.
const p = (over: Partial<StoreProduct>): StoreProduct => ({
  id: 'gid://shopify/Product/1', title: 'Women Dark Brown 4-Way Stretchable Flared Pants', handle: 'women-dark-brown-4-way-stretchable-flared-pants', sku: 'SDTFPDB_S',
  productType: 'Women 4-Way Stretchable Flared Pant', tags: ['women', 'SDTFP'], colour: 'Dark Brown', category: '4 Way Flared Pants', image: 'db.jpg', price: 1299, stock: 228,
  sizes: ['S', 'M', 'L', 'XL', '2XL', '3XL'], sizeCount: 6, ...over,
})
const palazzo = p({ id: '2', title: 'Women Jade Viscose Palazzo Pant', handle: 'jade-viscose-palazzo-pant', sku: 'SDVPLJA_XS', productType: 'Women Viscose Palazzo Pant', tags: ['women', 'SDPL', 'SDVPL'], colour: 'Jade', category: 'Palazzo' })
const BOTTOMS = GROUPED_PAGES.find(x => x.id === 'women-all-bottoms')!
const SHOP_ALL = GROUPED_PAGES.find(x => x.id === 'shop-all-women-2')!
const template = (codes: string) => `/* made by Shopify */ {"sections":{"category_page":{"type":"category-page","settings":{"codes_women":"${codes}","only_gender":"women"}}}}`

describe('Category pages', () => {
  it('reads the styles a page draws from its template', () => {
    expect(pageCodes(template('SDCP, sdpl ,SDWLP'), 'women')).toEqual(['SDCP', 'SDPL', 'SDWLP'])
    expect(pageCodes(template('SDCP'), 'men')).toEqual([])
    expect(pageCodes('not json', 'women')).toEqual([])
  })

  it('a style in the collection but not in the list is named as missing, never linked', () => {
    const { categories, left } = placeCategoryPage(BOTTOMS, ['SDPL'], [p({}), palazzo])
    expect(categories.flatMap(c => c.rows.map(r => r.code))).toEqual(['SDVPL'])   // the page finds it by its first style tag, SDPL
    expect(left.map(l => [l.product.handle, l.why])).toEqual([['women-dark-brown-4-way-stretchable-flared-pants', 'Not in the page\u2019s style list']])
  })

  it('leaves out what the page leaves out: Plus Size, the other gender, a Unisex product with a gendered copy', () => {
    const tee = p({ id: '5', title: 'Unisex Black Oversized T-shirt', handle: 'unisex-black', tags: ['women', 'SUOST'], sku: 'SUOSTBL_S' })
    const { categories: [category] } = placeCategoryPage(BOTTOMS, ['SDTFP', 'SUOST'], [p({}), p({ id: '3', title: 'Women Plus Size Black Flared Pants', handle: 'plus' }), p({ id: '4', title: 'Men Black Pant', handle: 'men' }), tee, { ...tee, id: '6', title: 'Women Black Oversized T-shirt', handle: 'women-black' }])
    expect(category.rows.flatMap(r => r.colours.map(c => c.handle))).toEqual(['women-dark-brown-4-way-stretchable-flared-pants', 'women-black'])
  })

  it('a link opens the category\u2019s own collection, on the style code and colour its ranking reads', () => {
    const { categories: [category] } = placeCategoryPage(BOTTOMS, ['SDTFP'], [p({})])
    const [row] = category.rows
    const link = buildLink('women', category, row, row.colours[0], BOTTOMS)
    expect(link.path).toBe('/women/all-bottoms/4-way-stretchable-flared-pant/women-dark-brown-4-way-stretchable-flared-pants')
    expect(link.target).toBe('/collections/women-all-bottoms/sdtfp?style=SDTFP&color=dark-brown')   // no report tag yet: the style's line
    expect(buildLink('women', category, row, { ...row.colours[0], own: true }, BOTTOMS).line).toBe('/collections/women-all-bottoms/women-dark-brown-4-way-stretchable-flared-pants')
    expect(buildLink('women', undefined, undefined, undefined, BOTTOMS)).toEqual({ path: '/women/all-bottoms', target: '/collections/women-all-bottoms', line: '/collections/women-all-bottoms', own: true })
  })

  it('a page holds one gender: no link for the other one', () => {
    expect(findLink([], { gender: 'men' }, BOTTOMS)).toBeNull()
    expect(findLink([], { gender: 'women' }, SHOP_ALL)?.target).toBe('/collections/shop-all-women-2')
    expect(describeLink('product', { gender: 'women', page: BOTTOMS.title })).toBe('Opens Women All Bottoms.')
  })

  it('every page sits in one tab, and no two pages share a short address', () => {
    const paths = GROUPED_PAGES.map(x => `/${x.gender}/${x.path}`)
    expect(new Set(paths).size).toBe(GROUPED_PAGES.length)
    expect(new Set(GROUPED_PAGES.map(x => x.id)).size).toBe(GROUPED_PAGES.length)
    expect([groupOfPage('men-all-jackets')?.id, groupOfPage('best-sellers-women')?.id, groupOfPage('risk-free-shopping')]).toEqual(['category-pages', 'shop-all', undefined])
  })
})

describe('Shop All', () => {
  const list = [p({}), palazzo, p({ id: '7', title: 'Women Fawn 4-Way Stretchable Flared Pants', handle: 'fawn', colour: 'Fawn', sizes: ['S', 'M'], stock: 9 }), p({ id: '8', title: 'Women Jade Flowy Top', handle: 'top', sku: 'SDVCTJA_S', tags: ['women', 'SDVCT'], category: 'Women Flowy Top' })]

  it('opens the row of the category field, by the page\u2019s own name for it', () => {
    const { categories } = placeShopAll(SHOP_ALL, [...list, { ...palazzo, id: '9', handle: 'rose', title: 'Women Rose Viscose Palazzo Pant', colour: 'Rose' }])
    const top = categories.find(c => c.slug === 'flowy-top')!
    expect([top.name, top.key]).toEqual(['Flowy Top', 'women-flowy-top'])
    expect(buildLink('women', top, top.rows[0], top.rows[0].colours[0], SHOP_ALL)).toMatchObject({
      path: '/women/shop-all/flowy-top/4-way-stretchable-flared-pant/women-jade-flowy-top', target: '/collections/shop-all-women-2/sdvct?category=women-flowy-top&style=SDVCT&color=dark-brown',
    })
  })

  it('never offers a colour the page hides: 40% or fewer of its sizes left, or the only colour of its row', () => {
    const { categories } = placeShopAll(SHOP_ALL, list)
    const why = Object.fromEntries(categories.flatMap(c => c.rows.flatMap(r => r.colours.map(x => [x.handle, x.hidden]))))
    expect(why.fawn).toMatch(/Too few sizes/)          // 2 of 6
    expect(why['jade-viscose-palazzo-pant']).toMatch(/only colour left/)
    const c = categories.find(x => x.slug === '4-way-flared-pants')!
    expect(findLink(categories, { gender: 'women', cat: c.slug, style: c.rows[0].slug, item: 'women-fawn-4-way-stretchable-flared-pants' }, SHOP_ALL)).toBeNull()
  })

  it('leaves out the rows the template hides', () => {
    const hides = shopAllHides('{"sections":{"s":{"type":"shop-all-men-v2","settings":{"category_hide":"Unisex Oversized T-shirt\\nPalazzo"}}}}')
    expect(hides).toEqual(['unisex-oversized-t-shirt', 'palazzo'])
    expect(placeShopAll(SHOP_ALL, list, hides).categories.map(c => c.slug)).not.toContain('palazzo')
  })
})

describe('What the page really does, and its visits', () => {
  it('promises the product first only when the live theme reads the link', () => {
    expect(ranksLinkedProduct("words.get('style') … linked: linked }")).toBe(true)
    expect(ranksLinkedProduct("get('category') … reps: reps }")).toBe(false)
    expect(leadsLinkedBlock('fams.find(sd90.linked)')).toBe(true)
    expect(leadsLinkedBlock("qs.get('gender')")).toBe(false)
  })

  it('counts a link by its exact page, and a Shop All category by its word', () => {
    const { categories: [category] } = placeCategoryPage(BOTTOMS, ['SDTFP'], [p({})])
    const q = visitsQuery(buildLink('women', category, category.rows[0], category.rows[0].colours[0], BOTTOMS), 30, BOTTOMS)
    expect(q).toContain("landing_page_path = '/collections/women-all-bottoms/sdtfp' AND landing_page_url CONTAINS 'style=SDTFP' AND landing_page_url CONTAINS 'color=dark-brown'")
    const [shop] = placeShopAll(SHOP_ALL, [p({}), palazzo]).categories
    expect(visitsQuery(buildLink('women', shop, undefined, undefined, SHOP_ALL), 30, SHOP_ALL)).toContain("landing_page_url CONTAINS 'category=4-way-flared-pants'")
  })
})
