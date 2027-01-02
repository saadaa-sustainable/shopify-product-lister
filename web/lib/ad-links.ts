// Ad links: short links that open a collection page on the product shown in the ad. Pure helpers, shared by the page, the API and the tests.
//
//   /women/winter-wear/zip-neck/zip-neck-sweatshirts/women-black-zip-neck-sweatshirt
//    gender  page         category   row (style)            colour (the product name)
//
// Shopify cannot serve that address itself, so each short link is a URL redirect to a collection address:
// /collections/<page>/<tags>?gender&cat|category&style&item. The <tags> part gives the link its own line in Shopify
// reports. What the page then does with the product is up to the page's own script: see Opens.
//
// One reader per kind of page, all giving the same shape (gender, category with its roundel, rows by style code, colours):
//   rfs         Risk Free Shopping: categories and rows are written in the theme section (parsePageConfig, buildCategory).
//   engine      Winter Wear: the Diwali engine's own rules, read from its script and template (parseEngine, placeEngine).
//   category    Women All Bottoms and the 10 like it: a row per style in the page's own list (placeCategoryPage).
//   shopall     Shop All, Best Sellers and the Shop All of one category: rows by the product's category field (placeShopAll).
//               Both rank through the theme's shared 90-day ranking, which reads ?style=CODE&color=Colour (rankedLink).
//   collection  any other published collection: category from the product's category field (placeCollection).
// The slug rules here must stay the same as in the page scripts.

export type Gender = 'women' | 'men'
export type PageKind = 'rfs' | 'engine' | 'category' | 'shopall' | 'collection'
/**
 * What a link does when its page opens. Read from the live theme, never assumed:
 *   product   the linked colour is the first card (Risk Free Shopping)
 *   category  the page opens on the linked category; the colour is not put first (Winter Wear until its script reads the item)
 *   only      the page shows only the linked style or colour (a plain product grid obeys a tag in the address)
 *   page      the whole page opens; its script ignores the product in the address
 */
export type Opens = 'product' | 'category' | 'only' | 'page'
/** One tab of the Ad links page. `id` is the collection handle: the page part of its short links. */
export interface AdPage {
  id: string; title: string; kind: PageKind; builtIn: boolean; template?: string
  /** Category pages and Shop All hold one gender. */
  gender?: Gender
  /** The page part of its short links, when that is not the handle: /women/all-bottoms/… */
  path?: string
}
export const RFS_PAGE: AdPage = { id: 'risk-free-shopping', title: 'Risk Free Shopping', kind: 'rfs', builtIn: true }
export const WINTER_PAGE: AdPage = { id: 'winter-wear', title: 'Winter Wear', kind: 'engine', builtIn: true, template: 'winter-wear' }
export const BUILT_IN_PAGES: readonly AdPage[] = [RFS_PAGE, WINTER_PAGE]

/** A tab that holds several pages: the team picks the page first, then the product. */
export interface PageGroup { id: string; title: string; pages: readonly AdPage[] }
const categoryPage = (gender: Gender, name: string, template: string, word = name.toLowerCase()): AdPage =>
  ({ id: `${gender}-all-${word}`, title: `${gender === 'men' ? 'Men' : 'Women'} All ${name}`, kind: 'category', builtIn: true, gender, path: `all-${word}`, template: `category-page${template}` })
const shopAllPage = (gender: Gender, title: string, id: string, path: string): AdPage => ({ id, title, kind: 'shopall', builtIn: true, gender, path })
export const PAGE_GROUPS: readonly PageGroup[] = [
  { id: 'category-pages', title: 'Category pages', pages: [
    categoryPage('women', 'Bottoms', '-bottoms-women'), categoryPage('women', 'Kurtas', '-kurtas-women'), categoryPage('women', 'Tops', '-tops'),
    categoryPage('women', 'Shirts', '-shirts-women'), categoryPage('women', 'T-Shirts', '-women'), categoryPage('women', 'Dresses', '-dresses'),
    categoryPage('men', 'Bottoms', '-bottoms-men'), categoryPage('men', 'Shirts', '-shirts-men'), categoryPage('men', 'T-Shirts', '-men'),
    categoryPage('men', 'Kurtas', '-kurtas-men'), categoryPage('men', 'Jackets', '-jackets-men'),
  ] },
  // Old and deprecated Shop All collections are left out on purpose.
  { id: 'shop-all', title: 'Shop All', pages: [
    shopAllPage('women', 'Shop All Women', 'shop-all-women-2', 'shop-all'), shopAllPage('women', 'Women Best Sellers', 'best-sellers-women', 'best-sellers'),
    shopAllPage('women', 'Shop All Women Topwear', 'shop-all-tops-1', 'shop-all-topwear'), shopAllPage('women', 'Shop All Women Bottoms', 'shop-all-women-bottoms-2', 'shop-all-bottoms'),
    shopAllPage('women', 'Shop All Women Kurtas', 'shop-all-women-kurtas-2', 'shop-all-kurtas'), shopAllPage('women', 'Shop All Women Tops', 'shop-all-women-tops-2', 'shop-all-tops'),
    shopAllPage('women', 'Shop All Women Shirts', 'shop-all-women-shirts-2', 'shop-all-shirts'), shopAllPage('women', 'Shop All Women T-Shirts', 'shop-all-women-tshirts-2', 'shop-all-t-shirts'),
    shopAllPage('women', 'Shop All Women Dresses', 'shop-all-women-dresses-2', 'shop-all-dresses'),
    shopAllPage('men', 'Shop All Men', 'shop-all-men-2', 'shop-all'), shopAllPage('men', 'Men Best Sellers', 'men-best-sellers', 'best-sellers'),
    shopAllPage('men', 'Shop All Men Topwear', 'men-shop-all-tops', 'shop-all-topwear'), shopAllPage('men', 'Shop All Men Bottoms', 'shop-all-men-bottoms-2', 'shop-all-bottoms'),
    shopAllPage('men', 'Shop All Men Kurtas', 'shop-all-men-kurtas-2', 'shop-all-kurtas'), shopAllPage('men', 'Shop All Men Shirts', 'shop-all-men-shirts-2', 'shop-all-shirts'),
    shopAllPage('men', 'Shop All Men T-Shirts', 'shop-all-men-tshirts-2', 'shop-all-t-shirts'), shopAllPage('men', 'Shop All Men Jackets', 'shop-all-men-jackets-2', 'shop-all-jackets'),
  ] },
]
export const GROUPED_PAGES: readonly AdPage[] = PAGE_GROUPS.flatMap(g => g.pages)
/** The tab a page sits under: its group, or the page itself. */
export const groupOfPage = (id: string): PageGroup | undefined => PAGE_GROUPS.find(g => g.id === id || g.pages.some(p => p.id === id))
const ranked = (page: AdPage) => page.kind === 'category' || page.kind === 'shopall'

/** `colour` is the product name's colour; `slug` is the last part of its link. */
export interface AdColour {
  name: string
  /** "Mint Green" */
  colour: string
  slug: string
  id?: string
  handle: string
  image: string | null
  /** The product carries its own report tag (= slug), so its link has its own line in Shopify reports. */
  own: boolean
  /** It can get that tag: only products with a gender tag are in the page's collection, so only their tag address opens. */
  canOwn: boolean
  price: number
  stock: number
  sizes: string[]
  /** In stock, but the page does not draw it. Says why. */
  hidden?: string
}
/** `also`: other codes of the same product that show in this row (Wide Leg Pant = SDWLP, SDBWP and SDBWLP). */
export interface AdRow { code: string; also: string[]; title: string; slug: string; tagged: boolean; colours: AdColour[] }
/**
 * `key`: what the page's own address calls the category, when that is not `slug` (the Diwali engine's ?category=).
 * `tag`: a tag every product of the category carries, so its line in Shopify reports is its own.
 */
export interface AdCategory { gender: Gender; name: string; slug: string; image: string; rows: AdRow[]; key?: string; tag?: string }
/** A style we sell that the page does not show, so nothing can link to it. `why` is set on pages read from their own collection. */
export interface MissingStyle { code: string; title: string; image: string | null; colours: number; stock: number; why?: string }

export interface StoreProduct {
  id?: string
  title: string
  handle: string
  /** Stock code of its first size (SMANJNB_S). Two products with the same one sell the same item. */
  sku?: string
  /** The product's colour field; empty = worked out from the name, as the page does. */
  colour?: string
  /** The product's category field (custom.category_filter_name) and its roundel picture (custom.category_filter_image). */
  category?: string
  categoryImage?: string | null
  productType: string
  tags: string[]
  image: string | null
  price: number
  stock: number
  sizes: string[]
  /** How many sizes the product has, sold out ones too. */
  sizeCount?: number
}

interface RawRow { code: string; also?: string[]; title: string; slug?: string }
interface RawCategory { name: string; img: string; coll: string; rails: RawRow[] }
export interface PageConfig { cats: { w: RawCategory[]; m: RawCategory[] } }

export const STORE_URL = 'https://saadaa.in'

export const slug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The categories and rows live in the theme section, so the Lister always offers what the page really shows. */
export function parsePageConfig(section: string): PageConfig {
  const json = /id="rfsx-cfg">([\s\S]*?)<\/script>/.exec(section)?.[1]
  if (!json) throw new Error('The Risk Free Shopping page setup was not found in the live theme.')
  return JSON.parse(json) as PageConfig
}

/** Same rules as the page: twins, bundles and hidden products never show there. */
export function isListed(p: StoreProduct): boolean {
  return !/pick any|combo|look|token|\bab\b|bundle|\bset\b/i.test(p.productType) && !/-2$/.test(p.handle) && !p.tags.includes('ab-hide')
}

/** The style tag. With a stock code, the style tag that code starts with wins, as on the page (styleCodeOf): a stray second style tag never splits a style. */
export function styleCode(tags: readonly string[], sku = ''): string {
  const codes = tags.map(t => t.toLowerCase().trim()).filter(t => /^s[dmu][a-z0-9]{2,4}$/.test(t))
  return codes.find(t => sku.toLowerCase().startsWith(t)) ?? codes[0] ?? ''
}

/** "Women Mint Green Airy Linen Short Kurta" in the row "Airy Linen Short Kurta" -> "Mint Green". Same rule as the page. */
export function colourName(name: string, rowTitle: string): string {
  const row = rowTitle.toLowerCase().split(/\s+/)
  return name.replace(/^(women|men|unisex)\s+/i, '').split(/\s+/).filter(w => !row.includes(w.toLowerCase())).join(' ') || name
}

/** The last part of each product's link: its name, or its handle when two products of the style share a name. */
export function linkSlugs(products: readonly StoreProduct[]): string[] {
  const names = products.map(p => slug(p.title))
  return names.map((n, i) => (names.indexOf(n) === names.lastIndexOf(n) ? n : products[i].handle))
}

const lower = (tags: readonly string[]) => tags.map(t => t.toLowerCase().trim())
/** Only products with a Women or Men tag are in a page's collection, so only their tag address opens. */
export const hasGender = (tags: readonly string[]) => lower(tags).some(t => t === 'women' || t === 'men')

/**
 * The report tag every product should carry and does not yet: the same words as the last part of its link.
 * With it, Shopify reports list the colour on its own line. Run over the Non Flash Sale collection every night.
 */
export function missingReportTags(products: readonly StoreProduct[]): { id: string; handle: string; tag: string }[] {
  const styles = new Map<string, StoreProduct[]>()
  for (const p of products) {
    if (!isListed(p) || !hasGender(p.tags)) continue
    const code = styleCode(p.tags)
    styles.set(code, [...(styles.get(code) ?? []), p])
  }
  return [...styles.values()].flatMap(list => {
    const slugs = linkSlugs(list)
    return list.flatMap((p, i) => (p.id && !lower(p.tags).includes(slugs[i]) ? [{ id: p.id, handle: p.handle, tag: slugs[i] }] : []))
  })
}

/** The colours of one row, in stock first. `canOwn`: the product is in the page's collection, so its own tag address opens. */
function rowColours(own: readonly StoreProduct[], rowTitle: string, canOwn: (p: StoreProduct) => boolean): AdColour[] {
  const slugs = linkSlugs(own)
  return own
    .map((p, i): AdColour => {
      const link = slugs[i], can = canOwn(p)
      return {
        name: p.title, colour: p.colour?.trim() || colourName(p.title, rowTitle), id: p.id, handle: p.handle, image: p.image, price: p.price, stock: p.stock, sizes: p.sizes,
        slug: link, canOwn: can, own: can && lower(p.tags).includes(link),
      }
    })
    .sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) || a.name.localeCompare(b.name))
}
const isTagged = (own: readonly StoreProduct[], gender: Gender) => own.some(p => p.tags.some(t => t.toLowerCase() === gender))

/** Risk Free Shopping: the categories and rows the theme section lists. */
export function buildCategory(gender: Gender, raw: RawCategory, products: readonly StoreProduct[]): AdCategory {
  const listed = products.filter(isListed)
  return {
    gender, name: raw.name, slug: slug(raw.name), image: raw.img,
    rows: raw.rails.map(r => {
      const also = r.also ?? []
      const codes = lower([r.code, ...also])
      const own = listed.filter(p => codes.includes(styleCode(p.tags)))
      return { code: r.code, also, title: r.title, slug: r.slug || slug(r.title), tagged: isTagged(own, gender), colours: rowColours(own, r.title, p => hasGender(p.tags)) }
    }).filter(r => r.colours.length > 0),
  }
}

/** What Risk Free Shopping leaves out: styles of the whole Non Flash Sale collection with stock that no row shows, most stock first.
 *  Checked against that collection and not the page's own category collections, because a style can be missing from those too
 *  (SDLP, 29 Dec 2026). A product with the same stock code as one the page shows is the same item under another name
 *  (Bandhgala and Modi = Nehru jacket, unisex tees = their Men and Women products), so it is not missing. */
export function missingStyles(products: readonly StoreProduct[], categories: readonly AdCategory[]): MissingStyle[] {
  const shown = new Set(categories.flatMap(c => c.rows.flatMap(r => r.colours.map(x => x.handle))))
  const items = new Set(products.filter(p => p.sku && shown.has(p.handle)).map(p => p.sku))
  const styles = new Map<string, MissingStyle>()
  for (const p of products) {
    const code = styleCode(p.tags).toUpperCase()
    if (!code || !p.stock || shown.has(p.handle) || (p.sku && items.has(p.sku)) || !isListed(p)) continue
    const m = styles.get(code) ?? { code, title: p.productType, image: p.image, colours: 0, stock: 0 }
    m.colours++
    m.stock += p.stock
    styles.set(code, m)
  }
  return [...styles.values()].sort((a, b) => b.stock - a.stock)
}

/** A tag every category of Risk Free Shopping has in stock together with its gender tag; it only names the line in Shopify reports. */
const CATEGORY_TAG: Record<string, string> = {
  'women/bottoms': 'women-bottomwear', 'men/bottoms': 'men-bottomwear', 'men/jackets': 'smanj',
  'women/winter-wear': 'winter-wears', 'men/winter-wear': 'winter-wears',
}

export interface AdLink { path: string; target: string; line: string; own: boolean }

/**
 * Category pages and Shop All. The page's ranking reads the style's code and the colour from the address (snippets/saadaa-rank90.liquid).
 *   /women/all-bottoms/wide-leg-pant/women-black-wide-leg-pant        /women/shop-all/wide-leg-pants/wide-leg-pant/…
 * Each collection holds one gender, so one tag is enough for a line of its own in Shopify reports.
 */
function rankedLink(gender: Gender, page: AdPage, category?: AdCategory, row?: AdRow, colour?: AdColour): AdLink {
  const tag = colour?.own ? colour.slug : row ? row.code.toLowerCase() : ''
  const line = `/collections/${page.id}${tag && `/${tag}`}`
  const path = ['', gender, page.path ?? page.id, page.kind === 'shopall' && category?.slug, row?.slug, colour?.slug].filter(x => typeof x === 'string').join('/')
  const query = [category?.key && `category=${category.key}`, row && `style=${row.code}`, colour && slug(colour.colour) && `color=${slug(colour.colour)}`].filter(Boolean).join('&')
  return { path, target: query ? `${line}?${query}` : line, line, own: !!tag || !category?.key }
}

/** `own` is false when the link shares a line with the whole gender page (products without a gender tag). */
export function buildLink(gender: Gender, category?: AdCategory, row?: AdRow, colour?: AdColour, page: AdPage = RFS_PAGE): AdLink {
  if (ranked(page)) return rankedLink(gender, page, category, row, colour)
  const base = `/collections/${page.id}`
  const tag = !category ? '' : row ? (row.tagged ? row.code.toLowerCase() : '')
    : page.kind === 'rfs' ? CATEGORY_TAG[`${gender}/${category.slug}`] ?? category.slug : category.tag ?? ''
  const line = colour?.own ? `${base}/${colour.slug}` : `${base}/${[gender, tag].filter(Boolean).sort().join('+')}`   // Shopify wants tags in alphabetical order, or it adds a second hop
  const path = ['', gender, page.id, category?.slug, row?.slug, colour?.slug].filter(x => x !== undefined).join('/')
  // The Diwali engine names the category in its own ?category= (its slug as the row label gives it).
  const cat = category && (page.kind === 'engine' ? `category=${category.key ?? category.slug}` : `cat=${category.slug}`)
  const query = [`gender=${gender}`, cat, row && `style=${row.slug}`, colour && `item=${colour.slug}`].filter(Boolean).join('&')
  return { path, target: `${line}?${query}`, line, own: !!colour?.own || !category || tag !== '' }
}

/** What the link does on its page, in plain words. Used on screen, so it never promises more than `opens` allows. */
export function describeLink(opens: Opens, t: { gender: Gender; category?: string; row?: string; colour?: string; page?: string }): string {
  if (!t.category && t.page) return `Opens ${t.page}.`
  const where = t.category ? `${t.category}` : `${t.gender === 'men' ? 'Men' : 'Women'} page`
  if (opens === 'page') return 'Opens the whole page. This page does not read the product in the address yet.'
  if (!t.category) return `Opens the ${t.gender === 'men' ? 'Men' : 'Women'} page.`
  if (!t.row) return opens === 'only' ? `Shows only ${where}.` : opens === 'product' ? `Opens on ${where}.` : `Opens on ${where}.`
  if (opens === 'only') return t.colour ? `Shows only ${t.colour}, in ${t.row}.` : `Shows only ${t.row}.`
  if (opens === 'category') return `Opens on ${where}. The page does not put ${t.colour ? t.colour : t.row} first yet.`
  if (!t.colour) return `Opens on ${where}, ${t.row} first.`
  return `${t.colour} is the first card, in ${t.row}, on ${where}.`
}

export interface LinkQuery { page?: string; gender?: string; cat?: string; style?: string; item?: string }

export const findColour = (catalogue: readonly AdCategory[], q: LinkQuery): AdColour | undefined =>
  catalogue.find(c => c.gender === q.gender && c.slug === q.cat)?.rows.find(r => r.slug === q.style)?.colours.find(c => c.slug === q.item)

/** Finds the pieces of a link in the catalogue, so the API never trusts text sent by the browser. */
export function findLink(catalogue: readonly AdCategory[], q: LinkQuery, page: AdPage = RFS_PAGE): AdLink | null {
  if (q.gender !== 'women' && q.gender !== 'men') return null
  if (page.gender && page.gender !== q.gender) return null
  if (!q.cat) return buildLink(q.gender, undefined, undefined, undefined, page)
  const category = catalogue.find(c => c.gender === q.gender && c.slug === q.cat)
  const row = q.style ? category?.rows.find(r => r.slug === q.style) : undefined
  const colour = q.item ? row?.colours.find(c => c.slug === q.item) : undefined
  if (!category || (q.style && !row) || (q.item && !colour) || colour?.hidden) return null
  return buildLink(q.gender, category, row, colour, page)
}

/** Shopify report filter for one link: what the served address contains. A longer name that starts the same is left out. */
export function visitsQuery(link: AdLink, days = 30, page: AdPage = RFS_PAGE): string {
  if (ranked(page)) {
    const words = [...new URLSearchParams(link.target.split('?')[1] ?? '')].filter(([k], _, all) => k !== 'category' || all.length === 1).map(([k, v]) => `landing_page_url CONTAINS '${k}=${v}'`)
    return `FROM sessions SHOW sessions, sessions_with_cart_additions WHERE ${[`landing_page_path = '${link.line}'`, ...words].join(' AND ')} SINCE -${days}d UNTIL today`
  }
  const params = [...new URLSearchParams(link.target.split('?')[1])]
  const [key, value] = params[params.length - 1]
  const where = [`landing_page_path CONTAINS '${page.id}'`, ...params.map(([k, v]) => `landing_page_url CONTAINS '${k}=${v}'`)]
  if (key === 'style' || key === 'item') where.push(`landing_page_url NOT CONTAINS '${key}=${value}-'`)
  return `FROM sessions SHOW sessions, sessions_with_cart_additions WHERE ${where.join(' AND ')} SINCE -${days}d UNTIL today`
}

// ── Pages the Lister reads from their products (Winter Wear, and every page the team adds) ──

interface Section { type?: string; disabled?: boolean; settings?: Record<string, unknown> }
interface Template { sections?: Record<string, Section> }
/** Theme templates start with a comment Shopify writes; strip it, then read the JSON. */
export function parseTemplate(text: string): Template {
  try { return JSON.parse(text.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, '')) as Template } catch { return {} }
}
const sectionOf = (t: Template, type: string) => Object.values(t.sections ?? {}).find(s => s.type === type && !s.disabled)
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export interface EngineSetup { women: string; men: string }
/** The two collections the Diwali engine reads, from its template. Null when the template is not the engine's. */
export function engineSetup(template: string): EngineSetup | null {
  const s = sectionOf(parseTemplate(template), 'diwali-special')?.settings
  const women = text(s?.source_collection)
  if (!women) return null
  return { women, men: s?.women_only === true ? '' : text(s?.men_collection) }
}
/** A page whose template shows the Risk Free Shopping page setup. */
export const isRfsTemplate = (template: string) => !!sectionOf(parseTemplate(template), 'rfs-cro')
/** Shopify's own product grid is the only design that obeys a tag in the address; the others load their products by script. */
export const collectionOpens = (template: string): Opens => (sectionOf(parseTemplate(template), 'main-collection') ? 'only' : 'page')

export interface EngineRules {
  /** Style code → row title, in the order the page shows them (WW_ROWS). */
  rows: Map<string, string>
  /** Row title → the short name on its roundel. */
  pills: Map<string, string>
  /** The script reads the colour in the address, so the colour is put first. */
  opensProduct: boolean
}
const pairs = (js: string | undefined) => [...(js ?? '').matchAll(/['"]?([\w -]+?)['"]?\s*:\s*'([^']*)'/g)].map(m => [m[1].trim(), m[2]] as const)
/** The row of each style and its order (WW_ROWS), the short names on the roundels, and whether the script reads ?item. */
export function parseEngine(script: string): EngineRules {
  const rows = pairs(/WW_ROWS\s*=\s*\{([^}]*)\}/.exec(script)?.[1])
  if (!rows.length) throw new Error('The Winter Wear row setup was not found in the live theme.')
  return {
    rows: new Map(rows),
    pills: new Map(pairs(/if \(WW_PAGE\) lbl = \(\{([^}]*)\}\)\[cat\.label\]/.exec(script)?.[1])),
    opensProduct: /\bURL_ITEM\b/.test(script),
  }
}

export const NO_CODE = 'No product code tag'
export const NO_GENDER = 'No Women or Men tag'
export const NO_CATEGORY = 'More'

/** The engine's own group for a product no row names (groupOf + CAT_MERGE, same order of tests). */
function engineGroup(type: string, gender: Gender): string {
  const l = type.toLowerCase()
  const g = /t-?shirt|polo/.test(l) ? 'T-Shirts' : /kurta/.test(l) ? 'Kurtas' : /shorts\b/.test(l) ? 'Shorts' : /pant|palazzo|trouser|pyjama|jogger|chino|jeans/.test(l) ? 'Pants'
    : /jacket/.test(l) ? 'Jackets' : /shirt/.test(l) ? 'Shirts' : /top\b|blouse|waist ?coat|vest|camisole|tunic/.test(l) ? 'Tops' : /dress/.test(l) ? 'Dresses' : /co-?ord|\bset\b/.test(l) ? 'Sets' : 'More'
  const merge: Record<string, string> = gender === 'men' ? { Jackets: 'Shirts', Pants: 'Bottomwear', Shorts: 'Bottomwear' } : { Pants: 'Bottoms', Shorts: 'Bottoms' }
  return merge[g] ?? g
}

const hidden = (p: StoreProduct) => p.tags.some(t => t.toLowerCase() === 'ab-hide')
const noGender = (s: string) => s.replace(/\b(women's|men's|womens|mens|women|men|unisex)\b/gi, ' ').replace(/\s+/g, ' ').trim()
/** The style's name: its product type without the gender word ("Women Zip Neck Sweatshirts" -> "Zip Neck Sweatshirts"). */
const styleName = (p: StoreProduct) => noGender(p.productType) || noGender(p.title) || p.title
const mostCommon = (list: readonly string[]) => [...new Set(list)].map(v => [v, list.filter(x => x === v).length] as const).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''

export interface Placed { categories: AdCategory[]; left: { product: StoreProduct; why: string }[] }
interface Slot { name: string; key?: string; row?: string }

/** Categories with one row per style code. Products come best seller first, so the first with stock gives the roundel's photo. */
function place(gender: Gender, products: readonly StoreProduct[], slotOf: (code: string, own: readonly StoreProduct[]) => Slot, order: readonly string[] = []): AdCategory[] {
  const styles = new Map<string, StoreProduct[]>()
  for (const p of products) { const c = styleCode(p.tags, p.sku); styles.set(c, [...(styles.get(c) ?? []), p]) }
  const cats = new Map<string, { slot: Slot; rows: AdRow[]; products: StoreProduct[] }>()
  for (const [code, own] of styles) {
    const slot = slotOf(code, own)
    const title = slot.row ?? mostCommon(own.map(styleName))
    const cat = cats.get(slug(slot.name)) ?? { slot, rows: [], products: [] }
    cat.rows.push({ code: code.toUpperCase(), also: [], title, slug: slug(title), tagged: isTagged(own, gender), colours: rowColours(own, title, p => hasGender(p.tags)) })
    cat.products.push(...own)
    cats.set(slug(slot.name), cat)
  }
  const at = (s: Slot) => { const i = order.indexOf(s.row ?? s.name); return i < 0 ? order.length : i }
  return [...cats.entries()].sort((a, b) => at(a[1].slot) - at(b[1].slot)).map(([id, c]): AdCategory => {
    // Two styles with one name need two addresses: the code sets them apart.
    const slugs = c.rows.map(r => r.slug)
    for (const r of c.rows) if (slugs.indexOf(r.slug) !== slugs.lastIndexOf(r.slug) || !r.slug) r.slug = [r.slug, r.code.toLowerCase()].filter(Boolean).join('-')
    return {
      gender, name: c.slot.name, slug: id, ...(c.slot.key ? { key: slug(c.slot.key) } : {}), rows: c.rows,
      image: c.products.find(p => p.categoryImage)?.categoryImage || (c.products.find(p => p.stock > 0 && p.image) ?? c.products.find(p => p.image))?.image || '',
      tag: c.rows.length === 1 && c.rows[0].tagged ? c.rows[0].code.toLowerCase() : '',
    }
  })
}

/** Winter Wear for one gender: one row per style, in the page's order. A Unisex product gives way to the Women or Men copy of its style, except the winter styles. */
export function placeEngine(gender: Gender, products: readonly StoreProduct[], rules: EngineRules): Placed {
  const word = new RegExp(`^${gender}\\s`, 'i')
  const unisex = (p: StoreProduct) => /^unisex\s/i.test(p.title)
  const winter = new Set(['suzns', 'surns', 'supfh', 'sufhj'])
  const copies = new Set(products.filter(p => word.test(p.title)).map(p => styleCode(p.tags, p.sku)))
  const left: Placed['left'] = [], show: StoreProduct[] = []
  for (const p of products) {
    if (hidden(p)) continue
    const code = styleCode(p.tags, p.sku)
    if (!code) left.push({ product: p, why: NO_CODE })
    else if (!(unisex(p) && copies.has(code) && !winter.has(code))) show.push(p)
  }
  const rowOf = (code: string, own: readonly StoreProduct[]) => rules.rows.get(code) ?? engineGroup(own[0].productType, gender)
  const categories = place(gender, show, (code, own) => {
    const row = rules.rows.get(code)
    const name = rowOf(code, own)
    return { name: rules.pills.get(name) ?? name, key: name, row }
  }, [...rules.rows.values()])
  return { categories, left }
}

/** A product's genders: its Women / Men tags; a Unisex product is both; else the first word of its name. */
export function gendersOf(p: StoreProduct): Gender[] {
  const has = (g: string) => p.tags.some(t => t.toLowerCase().trim() === g)
  const first = p.title.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  if (has('unisex') || first === 'unisex') return ['women', 'men']
  const out = (['women', 'men'] as const).filter(has)
  return out.length ? out : first === 'women' || first === 'men' ? [first] : []
}

/**
 * Any other collection. A style sits under the category most of its colours name in their category field, so a colour with an empty
 * field follows its style. A style with no category goes under "More" and can still be linked. Products without a code or gender are left out, and named.
 */
export function placeCollection(products: readonly StoreProduct[]): Placed {
  const left: Placed['left'] = [], by: Record<Gender, StoreProduct[]> = { women: [], men: [] }
  for (const p of products) {
    if (hidden(p)) continue
    const genders = gendersOf(p)
    if (!styleCode(p.tags, p.sku)) left.push({ product: p, why: NO_CODE })
    else if (!genders.length) left.push({ product: p, why: NO_GENDER })
    else for (const g of genders) by[g].push(p)
  }
  const slotOf = (_: string, own: readonly StoreProduct[]) => ({ name: mostCommon(own.map(p => p.category?.trim() ?? '').filter(Boolean)) || NO_CATEGORY })
  const categories = [...place('women', by.women, slotOf), ...place('men', by.men, slotOf)]
    .sort((a, b) => Number(a.name === NO_CATEGORY) - Number(b.name === NO_CATEGORY) || Number(a.gender === 'men') - Number(b.gender === 'men'))
  return { categories, left }
}

/** What a page leaves out, one line per code and reason, most stock first. A product without a code is named by its own title. */
export function leftOut(left: readonly { product: StoreProduct; why: string }[]): MissingStyle[] {
  const lines = new Map<string, MissingStyle>()
  for (const { product: p, why } of left) {
    const code = styleCode(p.tags, p.sku).toUpperCase()
    const id = `${code || p.handle}|${why}`
    const m = lines.get(id) ?? { code, title: code ? p.productType || p.title : p.title, image: p.image, colours: 0, stock: 0, why }
    m.colours++
    m.stock += p.stock
    m.image ??= p.image
    lines.set(id, m)
  }
  return [...lines.values()].sort((a, b) => b.stock - a.stock || a.code.localeCompare(b.code))
}

// ── Category pages and Shop All: both rank through the theme's shared 90-day ranking ──

/** The ranking puts the style and colour of the address first. Read from the live theme: a link never promises more than the page does. */
export const ranksLinkedProduct = (rankSnippet: string) => /\.get\('style'\)/.test(rankSnippet) && /linked: linked/.test(rankSnippet)
/** The category page's own script also moves the style's block to the top. */
export const leadsLinkedBlock = (script: string) => /sd90\.linked/.test(script)

/** The style codes a category page draws, from its template. A style that is not in this list is not on the page, even when it is in the collection. */
export function pageCodes(template: string, gender: Gender): string[] {
  const list = sectionOf(parseTemplate(template), 'category-page')?.settings?.[`codes_${gender}`]
  return text(list).split(',').map(c => c.trim().toUpperCase()).filter(Boolean)
}

/** One category page: a row per style in the page's list. Same tests as the page: its gender or Unisex, a gendered copy wins over Unisex, no Plus Size. */
export function placeCategoryPage(page: AdPage, codes: readonly string[], products: readonly StoreProduct[]): Placed {
  const gender = page.gender ?? 'women'
  const starts = new RegExp(`^${gender}\\s`, 'i')
  const ofPage = products.filter(p => !hidden(p) && !/plus\s*size/i.test(p.title) && (starts.test(p.title) || /^unisex\s/i.test(p.title)))
  const gendered = new Set(ofPage.filter(p => starts.test(p.title)).map(p => styleCode(p.tags, p.sku)))
  const shown = ofPage.filter(p => starts.test(p.title) || !gendered.has(styleCode(p.tags, p.sku)))
  const on = (p: StoreProduct) => codes.includes(styleCode(p.tags).toUpperCase())   // the page takes the first style tag: Palazzo is SDPL there, SDVPL by stock code
  const items = new Set(shown.filter(p => on(p) && p.sku).map(p => p.sku))   // Modi and Bandhgala are the Nehru jacket under other names
  const left = shown.filter(p => !on(p) && p.stock > 0 && isListed(p) && styleCode(p.tags, p.sku) && !(p.sku && items.has(p.sku)))
  return {
    categories: place(gender, shown.filter(on), () => ({ name: page.title })).map(c => ({ ...c, slug: page.path ?? c.slug })),
    left: left.map(product => ({ product, why: 'Not in the page’s style list' })),
  }
}

/** Shop All draws a colour only when more than this share of its sizes has stock (RATE in its script). */
const SHOP_ALL_RATE = 0.4
/** Rows the template hides by name ("Unisex Oversized T-shirt"). */
export function shopAllHides(template: string): string[] {
  const s = Object.values(parseTemplate(template).sections ?? {}).find(x => /^shop-all-/.test(x.type ?? '') && !x.disabled)
  return text(s?.settings?.category_hide).split(/[\n,]/).map(slug).filter(Boolean)
}
/** Shop All for one gender: the category field names the row, as on the page (?category= opens it). */
export function placeShopAll(page: AdPage, products: readonly StoreProduct[], hides: readonly string[] = []): Placed {
  const gender = page.gender ?? 'women'
  const placed = placeCollection(products.filter(isListed))
  const thin = new Set(products.filter(p => p.stock > 0 && p.sizeCount && p.sizes.length / p.sizeCount <= SHOP_ALL_RATE).map(p => p.handle))
  const own = placed.categories.filter(c => c.gender === gender && c.name !== NO_CATEGORY && !hides.includes(c.slug))
  const live = (c: AdCategory) => c.rows.flatMap(r => r.colours).filter(x => x.stock > 0 && !thin.has(x.handle)).length
  const lonely = own.filter(c => live(c) === 1)   // two or more rows with one colour each are folded into one row at the end of the page
  const why = (c: AdCategory, x: AdColour) => (thin.has(x.handle) ? 'Too few sizes left: the page hides it' : lonely.length > 1 && lonely.includes(c) ? 'The only colour left: the page shows it at the end' : undefined)
  const categories = own.map((c): AdCategory => {
    const name = noGender(c.name) || c.name
    return { ...c, name, slug: slug(name), key: c.slug, rows: c.rows.map(r => ({ ...r, colours: r.colours.map(x => ({ ...x, hidden: x.stock > 0 ? why(c, x) : undefined })) })) }
  })
  const none = placed.categories.filter(c => c.gender === gender && c.name === NO_CATEGORY).flatMap(c => c.rows.flatMap(r => r.colours.map(x => x.handle)))
  return { categories, left: [...placed.left, ...products.filter(p => none.includes(p.handle) && p.stock > 0).map(product => ({ product, why: 'No category field, so the page has no row for it' }))] }
}
