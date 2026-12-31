import {
  buildLink, collectionOpens, describeLink, engineSetup, findLink, gendersOf, isRfsTemplate, leftOut, NO_CATEGORY, NO_CODE, NO_GENDER,
  parseEngine, parseTemplate, placeCollection, placeEngine, visitsQuery, WINTER_PAGE, RFS_PAGE, type StoreProduct,
} from '@/lib/ad-links'

// Fixtures are read from the live theme (31 Dec 2026): the Winter Wear template and the engine's row setup. Kept small on purpose.
const WINTER_TEMPLATE = `/* CHANGE LOG BY DEVESH: test */
{
  "sections": {
    "winter_skin": { "type": "custom-liquid", "disabled": false, "settings": {} },
    "collection-banner": { "type": "collection-banner", "disabled": true },
    "main": { "type": "main-collection", "disabled": true },
    "diwali_special": { "type": "diwali-special", "settings": { "source_collection": "women-winter-wear", "men_collection": "men-winter-wear", "women_only": false } }
  },
  "order": ["winter_skin", "collection-banner", "main", "diwali_special"]
}`
const ENGINE_SCRIPT = `var WW_PAGE = /^winter-wear/.test(C.suffix || '');
  var WW_ROWS     = { suzns: 'Zip Neck Sweatshirts', surns: 'Round Neck Sweatshirts', supfh: 'Pullover Fleece Hoodies', sufhj: 'Full Zip Hoodie Jackets' };   // 1 Nov 2026
  if (WW_PAGE) lbl = ({ 'Zip Neck Sweatshirts': 'Zip Neck', 'Round Neck Sweatshirts': 'Round Neck', 'Pullover Fleece Hoodies': 'Hoodie', 'Full Zip Hoodie Jackets': 'Full Zip Hoodie' })[cat.label] || lbl;`

const product = (over: Partial<StoreProduct>): StoreProduct => ({
  id: 'gid://shopify/Product/1', title: 'Women Black Zip Neck Sweatshirt', handle: 'women-black-zip-neck-sweatshirt', productType: 'Women Zip Neck Sweatshirts',
  tags: ['Women', 'SUZNS'], sku: 'SUZNSBK_S', colour: 'Black', image: 'black.jpg', price: 1299, stock: 40, sizes: ['S', 'M'], ...over,
})
const rules = parseEngine(ENGINE_SCRIPT)

describe('Winter Wear reader: the engine\u2019s template and script', () => {
  it('reads the two collections from the engine section, and no men tab when the page is women only', () => {
    expect(engineSetup(WINTER_TEMPLATE)).toEqual({ women: 'women-winter-wear', men: 'men-winter-wear' })
    expect(engineSetup(WINTER_TEMPLATE.replace('"women_only": false', '"women_only": true'))).toEqual({ women: 'women-winter-wear', men: '' })
    expect(engineSetup('{"sections":{}}')).toBeNull()
  })

  it('reads the row of each style in the page\u2019s order, and the roundel names', () => {
    expect([...rules.rows.entries()]).toEqual([
      ['suzns', 'Zip Neck Sweatshirts'], ['surns', 'Round Neck Sweatshirts'], ['supfh', 'Pullover Fleece Hoodies'], ['sufhj', 'Full Zip Hoodie Jackets'],
    ])
    expect(rules.pills.get('Pullover Fleece Hoodies')).toBe('Hoodie')
    expect(rules.opensProduct).toBe(false)   // today: the script reads ?category and ?gender only
  })

  it('says the colour is put first once the script reads the item', () => {
    expect(parseEngine(`${ENGINE_SCRIPT}\n  var URL_ITEM = new URLSearchParams(location.search).get('item');`).opensProduct).toBe(true)
  })

  it('refuses a script without the row setup, rather than guessing rows', () => {
    expect(() => parseEngine('var x = 1;')).toThrow('row setup was not found')
  })

  it('reads the template with its leading comment, and says what kind of page it is', () => {
    expect(parseTemplate(WINTER_TEMPLATE).sections?.winter_skin?.type).toBe('custom-liquid')
    expect(parseTemplate('not json')).toEqual({})
    expect(isRfsTemplate(WINTER_TEMPLATE)).toBe(false)
    expect(collectionOpens(WINTER_TEMPLATE)).toBe('page')   // its main grid is switched off
  })
})

describe('Winter Wear reader: the products of each gender', () => {
  const women = [
    product({}),
    product({ id: 'gid://shopify/Product/2', title: 'Women Rose Taupe Zip Neck Sweatshirt', handle: 'women-rose-taupe-zip-neck-sweatshirt', sku: 'SUZNSRT_S', colour: 'Rose Taupe', stock: 0, sizes: [] }),
    product({ id: 'gid://shopify/Product/3', title: 'Women Round Neck Sweatshirt Hidden', handle: 'round-twin', productType: 'Women Round Neck Sweatshirts', tags: ['Women', 'SURNS', 'ab-hide'], sku: 'SURNSX_S' }),
    product({ id: 'gid://shopify/Product/4', title: 'Women Navy Round Neck Sweatshirt', handle: 'women-navy-round-neck-sweatshirt', productType: 'Women Round Neck Sweatshirts', tags: ['Women', 'SURNS'], sku: 'SURNSNV_S', colour: 'Navy', stock: 120 }),
    product({ id: 'gid://shopify/Product/5', title: 'Unisex Black Zip Neck Sweatshirt', handle: 'unisex-black-zip-neck', productType: 'Unisex Zip Neck Sweatshirts', tags: ['Unisex', 'SUZNS'], sku: 'SUZNSUB_S', colour: 'Black', stock: 25 }),
    product({ id: 'gid://shopify/Product/6', title: 'Women Oversized T-Shirt', handle: 'women-oversized-tee', productType: 'Women Oversized T-Shirt', tags: ['Women', 'SUOST'], sku: 'SUOSTW_S', colour: 'Olive', stock: 10 }),
    product({ id: 'gid://shopify/Product/7', title: 'Unisex Oversized T-Shirt', handle: 'unisex-oversized-tee', productType: 'Unisex Oversized T-Shirt', tags: ['Unisex', 'SUOST'], sku: 'SUOSTU_S', colour: 'Olive', stock: 10 }),
    product({ id: 'gid://shopify/Product/8', title: 'Women Tote', handle: 'women-tote', productType: 'Women Tote', tags: ['Women'], sku: 'TOTE_S', colour: 'Tan', stock: 5 }),
  ]

  it('gives one category per row, in the page\u2019s order, with the short roundel name and the row\u2019s own address', () => {
    const placed = placeEngine('women', women, rules)
    expect(placed.categories.map(c => [c.name, c.slug, c.key])).toEqual([
      ['Zip Neck', 'zip-neck', 'zip-neck-sweatshirts'],
      ['Round Neck', 'round-neck', 'round-neck-sweatshirts'],
      ['T-Shirts', 't-shirts', 't-shirts'],
    ])
    expect(placed.categories[0].rows[0]).toMatchObject({ code: 'SUZNS', title: 'Zip Neck Sweatshirts', slug: 'zip-neck-sweatshirts', tagged: true })
  })

  it('keeps the Unisex copy of a winter style beside the Women one, and drops a Unisex copy of any other style that has a Women copy', () => {
    const zip = placeEngine('women', women, rules).categories[0].rows[0].colours.map(c => c.colour)
    expect(zip).toEqual(['Black', 'Black', 'Rose Taupe'])   // stock first, then by name; the Unisex Black is there too
    const tees = placeEngine('women', women, rules).categories.find(c => c.name === 'T-Shirts')!
    expect(tees.rows[0].colours.map(c => c.name)).toEqual(['Women Oversized T-Shirt'])
  })

  it('never shows a product hidden by the ab-hide tag, and names a product with no style code as left out', () => {
    const placed = placeEngine('women', women, rules)
    expect(placed.categories.flatMap(c => c.rows.flatMap(r => r.colours.map(x => x.handle)))).not.toContain('round-twin')
    expect(placed.left.map(l => [l.product.handle, l.why])).toEqual([['women-tote', NO_CODE]])
  })

  it('puts the men copies in their own categories, by the same rules', () => {
    const men = [product({ title: 'Men Black Zip Neck Sweatshirt', handle: 'men-black-zip', productType: 'Men Zip Neck Sweatshirts', tags: ['Men', 'SUZNS'], sku: 'SUZNSMB_S' })]
    const placed = placeEngine('men', men, rules)
    expect(placed.categories.map(c => c.name)).toEqual(['Zip Neck'])
    expect(placed.categories[0].gender).toBe('men')
  })
})

describe('any other collection: category from the product\u2019s own field', () => {
  const products: StoreProduct[] = [
    product({ title: 'Women White Cotton Pant', handle: 'women-white-cotton-pant', productType: 'Women Cotton Pant', tags: ['Women', 'SDCP'], sku: 'SDCPWH_S', colour: 'White', category: 'Cotton Pants', stock: 30 }),
    product({ title: 'Women Black Cotton Pant', handle: 'women-black-cotton-pant', productType: 'Women Cotton Pant', tags: ['Women', 'SDCP'], sku: 'SDCPBK_S', colour: 'Black', category: '', stock: 0 }),
    product({ title: 'Women Mystery Top', handle: 'mystery-top', productType: 'Women Top', tags: ['Women', 'SDMT'], sku: 'SDMT_S', colour: 'Sage', category: '', stock: 8 }),
    product({ title: 'Bedsheet King', handle: 'bedsheet-king', productType: 'Bedsheet', tags: ['Home'], sku: 'BSK_S', colour: '', stock: 50 }),
    product({ title: 'Cotton Scarf', handle: 'cotton-scarf', productType: 'Scarf', tags: ['SDSC'], sku: 'SDSC_S', colour: 'Red', stock: 12 }),
  ]

  it('gives each style one row under the category its colours name, a colour with no field follows its style, and a style with none goes under More', () => {
    const placed = placeCollection(products)
    expect(placed.categories.map(c => [c.gender, c.name, c.rows.map(r => r.code)])).toEqual([
      ['women', 'Cotton Pants', ['SDCP']],
      ['women', NO_CATEGORY, ['SDMT']],
    ])
    expect(placed.categories[0].rows[0].colours.map(c => c.colour)).toEqual(['White', 'Black'])
    expect(placed.categories[0].rows[0].title).toBe('Cotton Pant')
  })

  it('names what it leaves out, with the reason, and never guesses a gender', () => {
    const placed = placeCollection(products)
    expect(placed.left.map(l => [l.product.handle, l.why])).toEqual([['bedsheet-king', NO_CODE], ['cotton-scarf', NO_GENDER]])
    expect(leftOut(placed.left).map(m => [m.code, m.why, m.colours, m.stock])).toEqual([
      ['', NO_CODE, 1, 50],          // most stock first
      ['SDSC', NO_GENDER, 1, 12],
    ])
  })

  it('reads the gender from the tags, or from a Unisex product, or the first word of the name', () => {
    expect(gendersOf(product({ tags: ['Unisex'] }))).toEqual(['women', 'men'])
    expect(gendersOf(product({ title: 'Men Grey Polo', tags: [] }))).toEqual(['men'])
    expect(gendersOf(product({ title: 'Scarf', tags: [] }))).toEqual([])
  })
})

describe('links for the new pages', () => {
  const women = placeEngine('women', [product({})], rules)
  const zip = women.categories[0]
  const row = zip.rows[0]
  const colour = row.colours[0]

  it('makes the Winter Wear short address, forwarding to its own collection line', () => {
    const link = buildLink('women', zip, row, colour, WINTER_PAGE)
    expect(link.path).toBe('/women/winter-wear/zip-neck/zip-neck-sweatshirts/women-black-zip-neck-sweatshirt')
    expect(link.target).toBe('/collections/winter-wear/suzns+women?gender=women&category=zip-neck-sweatshirts&style=zip-neck-sweatshirts&item=women-black-zip-neck-sweatshirt')
    expect(link.own).toBe(true)    // no colour tag on the product yet, so it counts on its style's own line (suzns)
  })

  it('finds the Winter Wear link by its page and its own category name', () => {
    const found = findLink(women.categories, { page: 'winter-wear', gender: 'women', cat: 'zip-neck', style: 'zip-neck-sweatshirts', item: 'women-black-zip-neck-sweatshirt' }, WINTER_PAGE)
    expect(found?.path).toBe('/women/winter-wear/zip-neck/zip-neck-sweatshirts/women-black-zip-neck-sweatshirt')
    expect(findLink(women.categories, { gender: 'women', cat: 'zip-neck', item: 'women-black-zip-neck-sweatshirt' }, WINTER_PAGE)).toBeNull()   // no style row named
  })

  it('makes a collection link on its own page, with its tag line', () => {
    const cotton = placeCollection([product({ title: 'Women White Cotton Pant', handle: 'w-white', productType: 'Women Cotton Pant', tags: ['Women', 'SDCP'], sku: 'SDCPWH_S', colour: 'White', category: 'Cotton Pants' })]).categories[0]
    const page = { id: 'cotton-trousers', title: 'Cotton Pants', kind: 'collection' as const, builtIn: false }
    const link = buildLink('women', cotton, cotton.rows[0], cotton.rows[0].colours[0], page)
    expect(link.path).toBe('/women/cotton-trousers/cotton-pants/cotton-pant/women-white-cotton-pant')
    expect(link.target).toBe('/collections/cotton-trousers/sdcp+women?gender=women&cat=cotton-pants&style=cotton-pant&item=women-white-cotton-pant')
  })

  it('says in plain words what each kind of page does, and never more than it does', () => {
    const t = { gender: 'women' as const, category: 'Zip Neck', row: 'Zip Neck Sweatshirts', colour: 'Black' }
    expect(describeLink('product', t)).toBe('Black is the first card, in Zip Neck Sweatshirts, on Zip Neck.')
    expect(describeLink('category', t)).toBe('Opens on Zip Neck. The page does not put Black first yet.')
    expect(describeLink('category', { ...t, colour: undefined })).toBe('Opens on Zip Neck. The page does not put Zip Neck Sweatshirts first yet.')
    expect(describeLink('only', t)).toBe('Shows only Black, in Zip Neck Sweatshirts.')
    expect(describeLink('page', t)).toBe('Opens the whole page. This page does not read the product in the address yet.')
    expect(describeLink('product', { gender: 'men' })).toBe('Opens the Men page.')
  })

  it('counts the visits of a Winter Wear link on its own page', () => {
    const q = visitsQuery(buildLink('women', zip, row, colour, WINTER_PAGE), 30, WINTER_PAGE)
    expect(q).toContain("landing_page_path CONTAINS 'winter-wear'")
    expect(q).toContain("landing_page_url CONTAINS 'category=zip-neck-sweatshirts'")
  })

  it('keeps Risk Free Shopping links as they were', () => {
    expect(buildLink('men', undefined, undefined, undefined, RFS_PAGE).target).toBe('/collections/risk-free-shopping/men?gender=men')
  })
})
