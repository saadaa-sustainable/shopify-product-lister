// Ad links for the Risk Free Shopping page. Pure helpers, shared by the page, the API and the tests.
//
//   /women/risk-free-shopping/kurtas/airy-linen-short-kurta/women-mint-green-airy-linen-short-kurta
//    gender                   category row (style)            colour (the product name)
//
// Shopify cannot serve that address itself, so each short link is a URL redirect to an address it can serve:
// /collections/risk-free-shopping/<tags>?gender&cat&style&item. The <tags> part gives the link its own line in
// Shopify reports; the page script (theme assets/rfs-cro.js) reads the rest and puts the linked row and colour first.
// The slug rules here must stay the same as in that script.

export type Gender = 'women' | 'men'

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
  /** It can get that tag: only products with a gender tag are in the Risk Free Shopping collection. */
  canOwn: boolean
  price: number
  stock: number
  sizes: string[]
}
/** `also`: other codes of the same product that show in this row (Wide Leg Pant = SDWLP, SDBWP and SDBWLP). */
export interface AdRow { code: string; also: string[]; title: string; slug: string; tagged: boolean; colours: AdColour[] }
export interface AdCategory { gender: Gender; name: string; slug: string; image: string; rows: AdRow[] }
/** A style we sell that the page does not show, so nothing can link to it. */
export interface MissingStyle { code: string; title: string; image: string | null; colours: number; stock: number }

export interface StoreProduct {
  id?: string
  title: string
  handle: string
  /** Stock code of its first size (SMANJNB_S). Two products with the same one sell the same item. */
  sku?: string
  /** The product's colour field; empty = worked out from the name, as the page does. */
  colour?: string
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

export const PAGE = '/collections/risk-free-shopping'
export const STORE_URL = 'https://saadaa.in'

export const slug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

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

export function styleCode(tags: readonly string[]): string {
  return tags.map(t => t.toLowerCase().trim()).find(t => /^s[dmu][a-z0-9]{2,4}$/.test(t)) ?? ''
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
/** Only products with a Women or Men tag are in the Risk Free Shopping collection, so only their tag address opens. */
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

export function buildCategory(gender: Gender, raw: RawCategory, products: readonly StoreProduct[]): AdCategory {
  const listed = products.filter(isListed)
  return {
    gender, name: raw.name, slug: slug(raw.name), image: raw.img,
    rows: raw.rails.map(r => {
      const also = r.also ?? []
      const codes = lower([r.code, ...also])
      const own = listed.filter(p => codes.includes(styleCode(p.tags)))
      const slugs = linkSlugs(own)
      return {
        code: r.code, also, title: r.title, slug: r.slug || slug(r.title),
        tagged: own.some(p => p.tags.some(t => t.toLowerCase() === gender)),
        colours: own
          .map((p, i): AdColour => {
            const link = slugs[i], canOwn = hasGender(p.tags)
            return {
            name: p.title, colour: p.colour?.trim() || colourName(p.title, r.title), id: p.id, handle: p.handle, image: p.image, price: p.price, stock: p.stock, sizes: p.sizes,
            slug: link, canOwn, own: canOwn && lower(p.tags).includes(link),
            }
          })
          .sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) || a.name.localeCompare(b.name)),
      }
    }).filter(r => r.colours.length > 0),
  }
}

/**
 * What the page leaves out: styles of the whole Non Flash Sale collection with stock that no row shows, most stock first.
 * Checked against that collection and not the page's own category collections, because a style can be missing from those too
 * (SDLP, 29 Dec 2026). A product with the same stock code as one the page shows is the same item under another name
 * (Bandhgala and Modi = Nehru jacket, unisex tees = their Men and Women products), so it is not missing.
 */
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

/** A tag every category has in stock together with its gender tag; it only names the line in Shopify reports. */
const CATEGORY_TAG: Record<string, string> = {
  'women/bottoms': 'women-bottomwear', 'men/bottoms': 'men-bottomwear', 'men/jackets': 'smanj',
  'women/winter-wear': 'winter-wears', 'men/winter-wear': 'winter-wears',
}

export interface AdLink { path: string; target: string; line: string; own: boolean }

/** `own` is false when the link shares a line with the whole gender page (products without a gender tag). */
export function buildLink(gender: Gender, category?: AdCategory, row?: AdRow, colour?: AdColour): AdLink {
  const tag = !category ? '' : row ? (row.tagged ? row.code.toLowerCase() : '') : CATEGORY_TAG[`${gender}/${category.slug}`] ?? category.slug
  const line = colour?.own ? `${PAGE}/${colour.slug}` : `${PAGE}/${[gender, tag].filter(Boolean).sort().join('+')}`   // Shopify wants tags in alphabetical order, or it adds a second hop
  const path = ['', gender, 'risk-free-shopping', category?.slug, row?.slug, colour?.slug].filter(x => x !== undefined).join('/')
  const query = [`gender=${gender}`, category && `cat=${category.slug}`, row && `style=${row.slug}`, colour && `item=${colour.slug}`].filter(Boolean).join('&')
  return { path, target: `${line}?${query}`, line, own: !!colour?.own || !category || tag !== '' }
}

export interface LinkQuery { gender?: string; cat?: string; style?: string; item?: string }

export const findColour = (catalogue: readonly AdCategory[], q: LinkQuery): AdColour | undefined =>
  catalogue.find(c => c.gender === q.gender && c.slug === q.cat)?.rows.find(r => r.slug === q.style)?.colours.find(c => c.slug === q.item)

/** Finds the pieces of a link in the catalogue, so the API never trusts text sent by the browser. */
export function findLink(catalogue: readonly AdCategory[], q: LinkQuery): AdLink | null {
  if (q.gender !== 'women' && q.gender !== 'men') return null
  if (!q.cat) return buildLink(q.gender)
  const category = catalogue.find(c => c.gender === q.gender && c.slug === q.cat)
  const row = q.style ? category?.rows.find(r => r.slug === q.style) : undefined
  const colour = q.item ? row?.colours.find(c => c.slug === q.item) : undefined
  if (!category || (q.style && !row) || (q.item && !colour)) return null
  return buildLink(q.gender, category, row, colour)
}

/** Shopify report filter for one link: what the served address contains. A longer name that starts the same is left out. */
export function visitsQuery(link: AdLink, days = 30): string {
  const params = [...new URLSearchParams(link.target.split('?')[1])]
  const [key, value] = params[params.length - 1]
  const where = [`landing_page_path CONTAINS 'risk-free-shopping'`, ...params.map(([k, v]) => `landing_page_url CONTAINS '${k}=${v}'`)]
  if (key === 'style' || key === 'item') where.push(`landing_page_url NOT CONTAINS '${key}=${value}-'`)
  return `FROM sessions SHOW sessions, sessions_with_cart_additions WHERE ${where.join(' AND ')} SINCE -${days}d UNTIL today`
}
