import { searchOptions } from '@/lib/ad-links-search'
import { foldText } from '@/lib/search/fuzzy'
import { missingReportTags } from '@/lib/ad-links'
import { buildCategory, buildLink, colourName, findLink, isListed, missingStyles, parsePageConfig, slug, visitsQuery, type StoreProduct } from '@/lib/ad-links'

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

  it('leaves out twins, bundles and empty rows, and puts sold-out colours last', () => {
    expect(isListed(product({ handle: 'kurta-2' }))).toBe(false)
    expect(isListed(product({ productType: 'Pick Any 3' }))).toBe(false)
    expect(isListed(product({ tags: ['ab-hide'] }))).toBe(false)
    expect(category.rows.map(r => r.code)).toEqual(['SDFSK'])
    expect(category.rows[0].colours.map(c => [c.colour, c.stock])).toEqual([['Mint Green', 40], ['Black', 0]])
  })

  it('shows older and newer codes of one product in one row, with one style link', () => {
    const wide = { name: 'Bottoms', img: 'b.jpg', coll: 'women-all-bottoms', rails: [{ code: 'SDWLP', also: ['SDBWP', 'SDBWLP'], title: 'Wide Leg Pant' }] }
    const pant = (colour: string, ...tags: string[]) => product({ title: `Women ${colour} Wide Leg Pants`, handle: `${colour}-pants`.toLowerCase(), productType: 'Women Wide Leg Pant', tags: ['Women', ...tags] })
    const c = buildCategory('women', wide, [pant('Olive', 'SDWLP'), pant('Black', 'SDBWP', 'SDWLP'), pant('Khaki', 'SDBWLP'), pant('Navy', 'SDLP')])
    expect(c.rows[0]).toMatchObject({ code: 'SDWLP', also: ['SDBWP', 'SDBWLP'], slug: 'wide-leg-pant', tagged: true })
    expect(c.rows[0].colours.map(x => x.name)).toEqual(['Women Black Wide Leg Pants', 'Women Khaki Wide Leg Pants', 'Women Olive Wide Leg Pants'])
    expect(buildLink('women', c, c.rows[0], c.rows[0].colours[1]).path).toBe('/women/risk-free-shopping/bottoms/wide-leg-pant/women-khaki-wide-leg-pants')
  })

  it('names every style of Non Flash Sale the page leaves out, also one its own collections do not hold', () => {
    const sdlp = { title: 'Women Beige Linen Blend Wide Leg Pant', productType: 'Women Linen Blend Wide Leg Pant', tags: ['Women', 'SDLP'] }
    const all = [
      ...list.map((p, i) => ({ ...p, sku: `KURTA${i}_S` })),
      product({ ...sdlp, handle: 'beige-sdlp', stock: 347, image: 'b.jpg' }), product({ ...sdlp, handle: 'black-sdlp', stock: 400 }),
      product({ ...sdlp, handle: 'grey-sdlp', stock: 0, sizes: [] }),                                             // sold out
      product({ handle: 'other-name', productType: 'Women Party Kurta', tags: ['Women', 'SDPTK'], sku: 'KURTA0_S' }),   // same item as a kurta the page shows
      product({ handle: 'set', productType: 'Pick Any 3', tags: ['SDCP'] }), product({ handle: 'twin-2', tags: ['SDTWN'] }), product({ handle: 'sheet', tags: ['Home'] }),
    ]
    expect(missingStyles(all, [category])).toEqual([
      { code: 'SDLP', title: 'Women Linen Blend Wide Leg Pant', image: 'b.jpg', colours: 2, stock: 747 },
      { code: 'SDXLK', title: 'Women Long Kurta', image: null, colours: 1, stock: 40 },
    ])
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
    const wide = line('SDWLP SDBWP SDBWLP', 'Women Wide Leg Pant'), linen = line('SDLP', 'Women Linen Blend Wide Leg Pant')
    expect(searchOptions([wide, linen], 'sdbwlp')).toEqual([wide])
    expect(searchOptions([wide, linen], 'sdlp')).toEqual([linen])
    const menZip = line('SUZNS', 'Men Zip Neck Sweatshirt')
    expect(searchOptions([zip, menZip], 'men zip neck')).toEqual([menZip])
    expect(searchOptions([zip, menZip], 'women zip neck')).toEqual([zip])
    expect(searchOptions([zip, menZip], 'zip neck')).toEqual([zip, menZip])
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
