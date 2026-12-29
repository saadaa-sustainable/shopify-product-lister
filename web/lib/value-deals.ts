// Value Deals = the block in the cart drawer (theme assets/cart-addsheet.js, "Value Deals"). Pure rules, shared by the
// page, the API and the tests. The cart script has the same rules; change both together.
//   6 products: 2 pair-it pieces of the newest item (custom.pair_it_with) · 2 Goodbye Edition · 2 other colours of the item.
//   Green price = price minus the full amount of the code the piece unlocks (owner, 30 Dec 2026: ₹500, not the ₹200 it adds
//   over RAHOSAADAA, because no code is applied until checkout). Nothing when the bag can already use that code.

export type Gender = 'Women' | 'Men' | 'Unisex'
export type Kind = 'top' | 'bottom' | 'other'

export interface VdProduct {
  id: string
  handle: string
  title: string
  type: string
  gender: Gender
  kind: Kind
  /** Same value = same style in another colour. */
  family: string
  colour: string
  image: string | null
  price: number
  mrp: number
  stock: number
  /** Size → pieces. Empty when the product has no sizes. */
  sizes: Record<string, number>
  goodbye: boolean
  /** Product ids, in the order the cart tries them. */
  pairs: string[]
}

export const MAX_PAIRS = 4
/** The cart shows a pair only from this stock on when it cannot check the size. */
export const LOW_STOCK = 10

const BUNDLE = /\b(pick any|parent|combo|pack of|set|co-?ords?|gift|coin|look|bundle)\b/i
const BOTTOM = /\b(pants?|trousers?|shorts|palazzo|chinos?|joggers?|skirt|pyjamas?|culottes?|leggings?|bottoms?)\b/i

export const isSingle = (type: string, title: string, tags: readonly string[]) =>
  !BUNDLE.test(`${type} ${title}`) && !tags.some(t => t.toLowerCase() === 'ab-hide')

export function genderOf(type: string, title: string): Gender | null {
  const text = `${type} ${title}`
  const women = /\bwomen\b/i.test(text), men = /\bmen\b/i.test(text)
  return women !== men ? (women ? 'Women' : 'Men') : /\bunisex\b/i.test(text) ? 'Unisex' : null
}

export const kindOf = (text: string): Kind => (/\b(dress|jumpsuit)\b/i.test(text) ? 'other' : BOTTOM.test(text) ? 'bottom' : 'top')

export const canPair = (item: Pick<VdProduct, 'id' | 'gender'>, pair: Pick<VdProduct, 'id' | 'gender'>) =>
  item.id !== pair.id && (item.gender === 'Unisex' || pair.gender === 'Unisex' || item.gender === pair.gender)

export type PairState = 'none' | 'low' | 'ok'
/** `low` = fewer than two pairs can show today, so the cart fills the gap with best sellers. */
export function pairState(item: VdProduct, byId: ReadonlyMap<string, VdProduct>): PairState {
  if (!item.pairs.length) return 'none'
  return item.pairs.filter(id => (byId.get(id)?.stock ?? 0) >= LOW_STOCK).length >= 2 ? 'ok' : 'low'
}

export interface Bag { pieces: number; amount: number }
const saving = (b: Bag) => (b.amount >= 2499 ? 500 : b.pieces >= 2 ? 300 : 0)
const codeFor = (amount: number) => (amount >= 2499 ? '500OFF' : 'RAHOSAADAA')

export interface Cut { cut: number; code: string }
/** The full amount of the code this piece unlocks; none when the bag can already use that code, or the code is worth more than the piece. */
export function cutFor(price: number, bag: Bag): Cut {
  const cut = saving({ pieces: bag.pieces + 1, amount: bag.amount + price })
  return cut > saving(bag) && cut < price ? { cut, code: codeFor(bag.amount + price) } : { cut: 0, code: '' }
}

export interface Deal extends Cut { product: VdProduct; why: string }

const NOUN = /(t-?shirt|sweatshirt|hoodie|jacket|kurta|trouser|palazzo|pant|shorts|chino|shirt|top|dress|polo|coat)s?\b(?!.*(t-?shirt|sweatshirt|hoodie|jacket|kurta|trouser|palazzo|pant|shorts|chino|shirt|top|dress|polo|coat))/i

/** The six cards the cart shows. `all` is in best-selling order. */
export function dealsFor(item: VdProduct, all: readonly VdProduct[], size: string, bag: Bag, pairIds: readonly string[] = item.pairs): { deals: Deal[]; code: string } {
  const byId = new Map(all.map(p => [p.id, p]))
  const used = new Set([item.family]), shown = new Set([item.id]), deals: Deal[] = []
  const inStock = (p: VdProduct) => (size && size in p.sizes ? p.sizes[size] > 0 : p.stock >= LOW_STOCK)
  const take = (list: readonly VdProduct[], n: number, why: (p: VdProduct) => string, sameStyle = false) => {
    let k = 0
    for (const p of list) {
      if (k >= n || deals.length >= 6) return
      if (shown.has(p.id) || !p.image || !inStock(p) || (!sameStyle && used.has(p.family))) continue
      shown.add(p.id); if (!sameStyle) used.add(p.family)
      deals.push({ product: p, why: why(p), ...cutFor(p.price, bag) }); k++
    }
  }
  const mine = all.filter(p => canPair(item, p)), missing = mine.filter(p => p.kind !== item.kind && p.kind !== 'other')
  take(pairIds.map(id => byId.get(id)).filter((p): p is VdProduct => !!p), 2, () => 'Pairs well')
  take(missing.filter(p => p.goodbye), 2, () => 'Goodbye Edition')
  const noun = (NOUN.exec(item.type || item.title)?.[1] ?? 'style').toLowerCase()
  take(all.filter(p => p.family === item.family), 2, p => (p.colour ? `Your ${noun} in ${p.colour}` : 'Another colour'), true)
  take(missing, 6, () => 'Best seller')
  const count = new Map<string, number>()
  let code = ''
  for (const d of deals) if (d.code) { count.set(d.code, (count.get(d.code) ?? 0) + 1); if (!code || count.get(d.code)! > count.get(code)!) code = d.code }
  return { deals, code: code || (saving(bag) ? codeFor(bag.amount) : '') }
}

/** Checks a save before it reaches Shopify; returns the reason it is refused, or null. */
export function pairProblem(item: VdProduct | undefined, pairs: readonly string[], byId: ReadonlyMap<string, VdProduct>): string | null {
  if (!item) return 'That product is not on the site.'
  if (pairs.length > MAX_PAIRS) return `Keep it to ${MAX_PAIRS} products.`
  if (new Set(pairs).size !== pairs.length) return 'The same product is there twice.'
  for (const id of pairs) {
    const p = byId.get(id)
    if (!p) return 'One of the products is not on the site any more.'
    if (!canPair(item, p)) return p.id === item.id ? 'A product cannot pair with itself.' : `${p.title} is for ${p.gender}, not ${item.gender}.`
    if (p.family === item.family) return `${p.title} is the same style in another colour. The cart already shows those.`
  }
  return null
}
