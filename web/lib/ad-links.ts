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
//   collection  any other published collection: category from the product's category field (placeCollection).
// The slug rules here must stay the same as in the page scripts.

export type Gender = 'women' | 'men'
export type PageKind = 'rfs' | 'engine' | 'collection'
/**
 * What a link does when its page opens. Read from the live theme, never assumed:
 *   product   the linked colour is the first card (Risk Free Shopping)
 *   category  the page opens on the linked category; the colour is not put first (Winter Wear until its script reads the item)
 *   only      the page shows only the linked style or colour (a plain product grid obeys a tag in the address)
 *   page      the whole page opens; its script ignores the product in the address
 */
export type Opens = 'product' | 'category' | 'only' | 'page'
/** One tab of the Ad links page. `id` is the collection handle: the page part of its short links. */
export interface AdPage { id: string; title: string; kind: PageKind; builtIn: boolean; template?: string }
export const RFS_PAGE: AdPage = { id: 'risk-free-shopping', title: 'Risk Free Shopping', kind: 'rfs', builtIn: true }
export const WINTER_PAGE: AdPage = { id: 'winter-wear', title: 'Winter Wear', kind: 'engine', builtIn: true, template: 'winter-wear' }
export const BUILT_IN_PAGES: readonly AdPage[] = [RFS_PAGE, WINTER_PAGE]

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

/** `own` is false when the link shares a line with the whole gender page (products without a gender tag). */
export function buildLink(gender: Gender, category?: AdCategory, row?: AdRow, colour?: AdColour, page: AdPage = RFS_PAGE): AdLink {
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
export function describeLink(opens: Opens, t: { gender: Gender; category?: string; row?: string; colour?: string }): string {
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
  if (!q.cat) return buildLink(q.gender, undefined, undefined, undefined, page)
  const category = catalogue.find(c => c.gender === q.gender && c.slug === q.cat)
  const row = q.style ? category?.rows.find(r => r.slug === q.style) : undefined
  const colour = q.item ? row?.colours.find(c => c.slug === q.item) : undefined
  if (!category || (q.style && !row) || (q.item && !colour)) return null
  return buildLink(q.gender, category, row, colour, page)
}

/** Shopify report filter for one link: what the served address contains. A longer name that starts the same is left out. */
export function visitsQuery(link: AdLink, days = 30, page: AdPage = RFS_PAGE): string {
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
