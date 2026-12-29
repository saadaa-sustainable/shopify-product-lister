import { searchOptions } from '@/lib/ad-links-search'
import { foldText } from '@/lib/search/fuzzy'
import { missingReportTags } from '@/lib/ad-links'
import { buildCategory, buildLink, colourName, findLink, isListed, parsePageConfig, slug, visitsQuery, type StoreProduct } from '@/lib/ad-links'

const product = (over: Partial<StoreProduct>): StoreProduct => ({
  title: 'Women Mint Green Airy Linen Short Kurta', handle: 'mint-green-airy-linen-short-kurta', productType: 'Women Airy Linen Short Kurta',
  tags: ['Women', 'SDFSK'], image: null, price: 899, stock: 40, sizes: ['S', 'M', 'L'], ...over,
})
const kurtas = { name: 'Kurtas', img: 'k.jpg', coll: 'women-all-kurtas', rails: [{ code: 'SDFSK', title: 'Airy Linen Short Kurta' }, { code: 'SDGONE', title: 'Gone' }] }
const list = [
  product({}),
  product({ title: 'Women Black Airy Linen Short Kurta', handle: 'black-airy-linen-short-kurta', stock: 0, sizes: [] }),
  product({ handle: 'mint-2', tags: ['Women', 'SDFSK'] }),
  product({ title: 'Women Beige Long Kurta', handle: 'beige-long', productType: 'Women Long Kurta', tags: ['Women', 'SDXLK'] }),
]
const category = buildCategory('women', kurtas, list)

describe('ad links', () => {
  it('makes the address the owner asked for, forwarding to a page Shopify reports on its own line', () => {
    const [row] = category.rows
    const link = buildLink('women', category, row, row.colours[0])
    expect(link.path).toBe('/women/risk-free-shopping/kurtas/airy-linen-short-kurta/women-mint-green-airy-linen-short-kurta')
    expect(link.target).toBe('/collections/risk-free-shopping/sdfsk+women?gender=women&cat=kurtas&style=airy-linen-short-kurta&item=women-mint-green-airy-linen-short-kurta')
    expect(link.own).toBe(true)
  })

  it('links the whole page, a category and a style too', () => {
    expect(buildLink('men')).toEqual({ path: '/men/risk-free-shopping', target: '/collections/risk-free-shopping/men?gender=men', line: '/collections/risk-free-shopping/men', own: true })
    expect(buildLink('women', category).target).toBe('/collections/risk-free-shopping/kurtas+women?gender=women&cat=kurtas')
    expect(buildLink('women', category, category.rows[0]).path).toBe('/women/risk-free-shopping/kurtas/airy-linen-short-kurta')
  })

  it('counts a style without a gender tag under the whole gender page', () => {
    const c = buildCategory('women', kurtas, [product({ tags: ['SDFSK'] })])
    const link = buildLink('women', c, c.rows[0])
    expect(link).toMatchObject({ line: '/collections/risk-free-shopping/women', own: false })
  })

  it('uses the short slug of a row when the page setup gives one', () => {
    const c = buildCategory('men', { ...kurtas, rails: [{ code: 'SMFSK', title: 'Short Kurta', slug: 'airy-linen-short-kurta' }] }, [product({ tags: ['Men', 'SMFSK'] })])
    expect(c.rows[0]).toMatchObject({ title: 'Short Kurta', slug: 'airy-linen-short-kurta' })
  })

  it('leaves out twins, bundles and empty rows, puts sold-out colours last and names styles with no row', () => {
    expect(isListed(product({ handle: 'kurta-2' }))).toBe(false)
    expect(isListed(product({ productType: 'Pick Any 3' }))).toBe(false)
    expect(isListed(product({ tags: ['ab-hide'] }))).toBe(false)
    expect(category.rows.map(r => r.code)).toEqual(['SDFSK'])
    expect(category.rows[0].colours.map(c => [c.colour, c.stock])).toEqual([['Mint Green', 40], ['Black', 0]])
    expect(category.missing).toEqual([{ code: 'SDXLK', title: 'Women Long Kurta', colours: 1 }])
  })

  it('gives two products with one name different links', () => {
    const c = buildCategory('women', kurtas, [product({ handle: 'a' }), product({ handle: 'b' })])
    expect(c.rows[0].colours.map(x => x.slug).sort()).toEqual(['a', 'b'])
  })

  it('names the colour the way the page does', () => {
    expect(colourName('Women Mint Green Airy Linen Short Kurta', 'Airy Linen Short Kurta')).toBe('Mint Green')
    expect(slug('  Women Dark Grey  T-Shirt! ')).toBe('women-dark-grey-t-shirt')
  })

  it('only accepts links the page can open', () => {
    expect(findLink([category], { gender: 'women', cat: 'kurtas', style: 'airy-linen-short-kurta' })?.path).toBe('/women/risk-free-shopping/kurtas/airy-linen-short-kurta')
    expect(findLink([category], { gender: 'women', cat: 'kurtas', style: 'https-evil' })).toBeNull()
    expect(findLink([category], { gender: 'women', cat: 'kurtas', style: 'airy-linen-short-kurta', item: 'nope' })).toBeNull()
    expect(findLink([category], { gender: 'kids' })).toBeNull()
  })

  it('counts visits of this link only, not of a longer name that starts the same', () => {
    const q = visitsQuery(buildLink('women', category, category.rows[0]))
    expect(q).toContain("landing_page_url CONTAINS 'style=airy-linen-short-kurta'")
    expect(q).toContain("landing_page_url NOT CONTAINS 'style=airy-linen-short-kurta-'")
  })

  it('reads the categories from the theme section, and says so when they are gone', () => {
    expect(parsePageConfig('<script type="application/json" id="rfsx-cfg">{"cats":{"w":[],"m":[]}}</script>').cats.w).toEqual([])
    expect(() => parsePageConfig('<div></div>')).toThrow('page setup was not found')
  })

  it('forgives typing mistakes in names but never offers another product code', () => {
    const line = (code: string, name: string) => ({ hay: foldText(`${code} ${name}`), key: foldText(code) })
    const zip = line('SUZNS', 'Women Zip Neck Sweatshirt'), round = line('SURNS', 'Women Round Neck Sweatshirt'), page = { hay: foldText('Women page') }
    const all = [zip, round, page]
    expect(searchOptions(all, 'suzns')).toEqual([zip])
    expect(searchOptions(all, 'su')).toEqual([zip, round])
    expect(searchOptions(all, 'sweatshrt womn')).toEqual([zip, round])
    expect(searchOptions(all, 'su round')).toEqual([round])
    expect(searchOptions(all, '  ')).toEqual(all)
  })

  it('gives a colour its own report line once its product carries the tag, and the style line until then', () => {
    const tag = 'women-mint-green-airy-linen-short-kurta'
    const line = (tags: string[]) => { const c = buildCategory('women', kurtas, [product({ tags })]); return buildLink('women', c, c.rows[0], c.rows[0].colours[0]) }
    expect(line(['Women', 'SDFSK', tag])).toMatchObject({ line: `/collections/risk-free-shopping/${tag}`, own: true, target: `/collections/risk-free-shopping/${tag}?gender=women&cat=kurtas&style=airy-linen-short-kurta&item=${tag}` })
    expect(line(['Women', 'SDFSK']).line).toBe('/collections/risk-free-shopping/sdfsk+women')
    expect(line(['SDFSK', tag]).line).toBe('/collections/risk-free-shopping/women')   // no gender tag = not in the collection, so its tag address would not open
  })

  it('the nightly job tags listed Women and Men products once, with the words their link uses', () => {
    const all = [
      product({ id: 'a' }),
      product({ id: 'b', title: 'Women Black Airy Linen Short Kurta', handle: 'black', tags: ['Women', 'SDFSK', 'women-black-airy-linen-short-kurta'] }),
      product({ id: 'c', title: 'Bedsheet', handle: 'bedsheet', tags: ['Home'] }),
      product({ id: 'd', handle: 'twin-2', tags: ['ab-hide'] }),
      product({ id: 'e', title: 'Men Grey Polo', handle: 'grey-polo-a', tags: ['Men', 'SMDPT'] }),
      product({ id: 'f', title: 'Men Grey Polo', handle: 'grey-polo-b', tags: ['Men', 'SMDPT'] }),
    ]
    expect(missingReportTags(all)).toEqual([
      { id: 'a', handle: 'mint-green-airy-linen-short-kurta', tag: 'women-mint-green-airy-linen-short-kurta' },
      { id: 'e', handle: 'grey-polo-a', tag: 'grey-polo-a' },
      { id: 'f', handle: 'grey-polo-b', tag: 'grey-polo-b' },
    ])
    const c = buildCategory('women', kurtas, [product({ id: 'a', tags: ['Women', 'SDFSK', missingReportTags(all)[0].tag] })])
    expect(c.rows[0].colours[0].own).toBe(true)
  })
})
