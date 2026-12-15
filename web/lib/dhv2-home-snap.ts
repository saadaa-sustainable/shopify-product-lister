/** Builds the Dhanteras v2 home "shop tabs" snapshot (sections/dhv2-home-shop.liquid):
 *
 *    assets/dhv2-home-snap.json       every tab / gender / Pick Any list, ranked — the page reads this
 *                                     instead of ~15 Storefront calls per visitor
 *    snippets/dhv2-home-first.liquid  the WOMEN tab bar + first 6 WOMEN · Top Wear cards, server-rendered
 *
 *  A line-for-line port of liveList / families / card in the theme's assets/dhv2-home-shop.js, which
 *  .dhv2-work/build_home_snap.js used to run in a headless browser. It asks the Storefront API the same
 *  questions the page does, so "rank" is the collection's BEST_SELLING position and stock is
 *  quantityAvailable — exactly what the page falls back to when the snapshot is missing or older than
 *  48 h. Change the ranking here and in dhv2-home-shop.js together, or the fallback and the snapshot
 *  disagree.
 *
 *  Tabs, collections and the card limit come from the section's own settings in templates/index.json,
 *  so editing the tabs in the theme editor is picked up the next night.
 *
 *  This file imports types only, so `node` can run it directly for a dry-run diff.
 */

export const SNAP_FILE = 'assets/dhv2-home-snap.json'
export const FIRST_FILE = 'snippets/dhv2-home-first.liquid'
const SECTION_TYPE = 'dhv2-home-shop'
const SF_VERSION = '2025-10'   // = the API path in dhv2-home-shop.js

/** One page's snapshot: theme files to write, list sizes, and tonight's change against the file now on
 *  the theme — in the shape the Nightly page's "What changed" reads (lib/nightly-view ChangedPage). */
export interface ThemeSnapshot { files: Record<string, string>; counts: Record<string, number>; diff: SnapDiff }
export interface SnapMove { id: string; img: string; colour: string; style: string; from: number; to: number; was?: string }
export interface SnapGroup { gender: string; count: number; reordered: boolean; moves: SnapMove[]; subline: string }
export interface SnapDiff { page: { title: string }; unit: 'card'; beforeCount: number; afterCount: number; added: string[]; removed: string[]; genders: SnapGroup[]; error?: string }
/** Reads a file from the target theme; null when it does not exist. */
export type ReadThemeFile = (filename: string) => Promise<string | null>

type Gender = 'women' | 'men'
interface Tab { label: string; kind: string; codes: Record<string, 1>; isNew: Record<string, 1>; match: string; va: string; extra?: string }
interface Settings { women_collection: string; men_collection: string; limit: number; tabs: string }
/* Card fields, in the order the page writes them — key order is what makes the JSON byte-identical. */
export interface Card {
  h: string; t: string; pt: string; col?: string; tags?: string[]; sc?: string; inv?: number; rank?: number; g?: string
  img: string; price: number; cmp: number; full?: boolean; fill?: number; sz: string; ns?: number; r?: number; rn?: number
  bundle?: boolean; ncol?: number; sibs?: Card[] | { h: string; img: string }[]; b?: string
}

const SIZE_ORDER: Record<string, number> = { XXS: 0, XS: 1, S: 2, M: 3, L: 4, XL: 5, '2XL': 6, XXL: 6, '3XL': 7, '4XL': 8, '5XL': 9 }
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const ENT: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (s: unknown) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ENT[c])
const cdn = (u: string, w: number) => (u ? u.replace(/([?&])width=\d+/, '$1width=' + w) : '')
const styleCode = (tags: string[]) => tags.find(t => /^s[dmu][a-z0-9]{2,4}$/.test(t)) ?? ''

/* The Storefront token is the public one the theme ships in dhv2-home-shop.js; it is an env var only so
   rotating it does not need a code change. */
async function gql<T>(query: string): Promise<T> {
  const token = process.env.SHOPIFY_STOREFRONT_TOKEN
  if (!token) throw new Error('SHOPIFY_STOREFRONT_TOKEN is not set')
  const r = await fetch(`https://${process.env.SHOPIFY_STORE}/api/${SF_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': token },
    body: JSON.stringify({ query }),
  })
  if (!r.ok) throw new Error(`Storefront API ${r.status}`)
  const j = (await r.json()) as { data?: T; errors?: { message: string }[] }
  if (j.errors?.length) throw new Error(`Storefront API: ${j.errors.map(e => e.message).join('; ')}`)
  return j.data as T
}

/** The section's settings from templates/index.json, with the schema's defaults for anything unset. */
export function sectionSettings(indexJson: string): Settings {
  const tpl = JSON.parse(indexJson.replace(/^\s*\/\*[\s\S]*?\*\//, '')) as { sections: Record<string, { type: string; disabled?: boolean; settings?: Partial<Settings> }> }
  const s = Object.values(tpl.sections).find(x => x.type === SECTION_TYPE && !x.disabled)
  if (!s) throw new Error(`No enabled ${SECTION_TYPE} section on the home page`)
  return { women_collection: 'women-shop-all', men_collection: 'men', limit: 0, tabs: '', ...s.settings }
}

/** = init()'s data-cfg parse: gender|Label|kind|codes, handle or tag|view all link|NEW codes (coll only). */
function parseTabs(cfg: string) {
  const tabs: Record<Gender, Tab[]> = { women: [], men: [] }, best: Record<Gender, string> = { women: '', men: '' }
  for (const ln of cfg.split('\n')) {
    const f = ln.split('|').map(s => s.trim())
    if (f.length < 3 || !(f[0] in tabs)) continue
    const g = f[0] as Gender
    if (f[1] === '_best') { best[g] = (f[3] || '').toLowerCase(); continue }
    const codes: Record<string, 1> = {}, isNew: Record<string, 1> = {}
    for (const c of ((f[2] === 'coll' ? f[5] : f[3]) || '').split(',')) {
      const p = c.split(':'), k = p[0].trim().toLowerCase()
      if (!k) continue
      codes[k] = 1
      if ((p[1] || '').trim().toUpperCase() === 'NEW') isNew[k] = 1
    }
    tabs[g].push({ label: f[1], kind: f[2], codes, isNew, match: (f[3] || '').toLowerCase(), va: f[4] || '', extra: f[2] === 'coll' ? '' : (f[5] || '').toLowerCase() })   // extra = a 2nd collection merged in (Winter Wear: unisex-shop-all)
  }
  return { tabs, best }
}

interface SfProduct {
  title: string; handle: string; productType: string | null; tags: string[] | null; totalInventory: number | null
  featuredImage: { url: string } | null
  col: { value: string } | null; rating: { value: string } | null; count: { value: string } | null; lr: { value: string } | null; ln: { value: string } | null
  variants: { nodes: { quantityAvailable: number | null; price: { amount: string } | null; compareAtPrice: { amount: string } | null; selectedOptions: { name: string; value: string }[] | null }[] } | null
}
const FIELDS = ' title handle productType tags totalInventory featuredImage { url(transform: {maxWidth: 440}) } col: metafield(namespace: "custom", key: "product_variant_name") { value }'
  + ' rating: metafield(namespace: "custom", key: "review_rating") { value } count: metafield(namespace: "custom", key: "review_count") { value }'
  + ' lr: metafield(namespace: "loox", key: "avg_rating") { value } ln: metafield(namespace: "loox", key: "num_reviews") { value }'
  + ' variants(first: 20) { nodes { quantityAvailable price { amount } compareAtPrice { amount } selectedOptions { name value } } }'

function norm(n: SfProduct, rank: number): Card {
  const vs = n.variants?.nodes ?? [], sizes: string[] = []
  let gt0 = 0
  for (const v of vs) {
    const s = (v.selectedOptions ?? []).find(o => /size/i.test(o.name))?.value
    if ((v.quantityAvailable || 0) > 0) { gt0++; if (s && !sizes.includes(s)) sizes.push(s) }
  }
  sizes.sort((a, b) => (SIZE_ORDER[a] ?? 99) - (SIZE_ORDER[b] ?? 99))
  const v = vs.find(x => (x.quantityAvailable ?? 0) > 0) ?? vs[0]
  const price = parseFloat(v?.price?.amount || '0'), cmp = parseFloat(v?.compareAtPrice?.amount || '0')
  const tags = (n.tags ?? []).map(t => t.toLowerCase().trim())
  return { h: n.handle, t: n.title, pt: n.productType || '', col: (n.col?.value || '').trim().toLowerCase(), tags, sc: styleCode(tags) || n.handle, inv: n.totalInventory || 0, rank,
    img: n.featuredImage ? n.featuredImage.url : '', price, cmp: cmp > price ? cmp : price * 2,
    full: vs.length > 0 && gt0 === vs.length, fill: vs.length ? gt0 / vs.length : 0,
    sz: sizes.length > 1 ? sizes[0] + ' – ' + sizes[sizes.length - 1] : (sizes[0] || ''), ns: sizes.length,
    r: parseFloat(n.rating?.value || n.lr?.value || '0') || 0, rn: parseInt(n.count?.value || n.ln?.value || '0', 10) || 0 }
}

/** A collection in BEST_SELLING order, up to ~500 products; "rank" = position in that order. */
async function loadColl(handle: string): Promise<Card[]> {
  const out: Card[] = []
  let after: string | null = null
  for (;;) {
    const d: { collection: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: SfProduct[] } } | null } =
      await gql(`{ collection(handle: "${handle.replace(/["\\]/g, '')}") { products(first: 125, sortKey: BEST_SELLING${after ? `, after: "${after}"` : ''}) { pageInfo { hasNextPage endCursor } nodes {${FIELDS} } } } }`)
    const c = d.collection
    if (!c) return out
    for (const n of c.products.nodes) out.push(norm(n, out.length))
    if (!c.products.pageInfo.hasNextPage || out.length >= 500) return out
    after = c.products.pageInfo.endCursor
  }
}

function rankSort(a: Card, b: Card) {
  if (a.full !== b.full) return a.full ? -1 : 1
  if (a.rank !== b.rank) return a.rank! - b.rank!
  if (a.inv !== b.inv) return b.inv! - a.inv!
  return b.fill! - a.fill!
}

/** One card per style family, families in rank order; each card takes the family's best colour no earlier
 *  card in the tab already shows (owner: no row of Rose Taupe), else the family's best. The family's other
 *  colours with an image become the card's swipe frames. */
function families(list: Card[], limit: number): Card[] {
  const fam: Record<string, Card[]> = {}, used: Record<string, 1> = {}
  let order: string[] = []
  for (const p of list) { const k = p.sc! + (/^unisex\s/i.test(p.t || '') ? '|u' : ''); if (!fam[k]) { fam[k] = []; order.push(k) } fam[k].push(p) }   // Unisex = its own card
  if (limit > 0) order = order.slice(0, limit)
  return order.map(k => {
    const arr = fam[k], pk = arr.find(p => !p.col || !used[p.col]) ?? arr[0]
    if (pk.col) used[pk.col] = 1
    return { ...pk, ncol: arr.length, sibs: arr.filter(q => q !== pk && q.img).slice(0, 6) }
  })
}

/** A Unisex product is left out when the list holds a Men / Women copy of the same style code for the
 *  gender shown (SUOST today; the winter styles once split) — = dhv2-home-shop.js pick(t, list, g). */
const dedupe = (l: Card[]) => { const seen = new Set<string>(); return l.filter(p => (seen.has(p.h) ? false : (seen.add(p.h), true))) }

export function pick(t: Tab, list: Card[], limit: number, g: string): Card[] {
  const codesOn = Object.keys(t.codes).length
  const gw = g === 'men' ? /^men\s/i : /^women\s/i
  const gCodes = new Set(list.filter(p => gw.test(p.t || '')).map(p => p.sc))
  const inTab = list.filter(p => {
    if (!(p.inv! > 0) || !p.ns) return false
    if (/^unisex\s/i.test(p.t || '') && gCodes.has(p.sc) && !t.extra) return false   // a tab with an extra collection keeps Unisex beside the gender copy
    if (t.extra && (g === 'men' ? /^women\s/i : /^men\s/i).test(p.t || '')) return false   // the extra collection holds both genders' copies
    if (t.kind === 'coll' && /bottom/i.test(t.label) && /sweatshirt|hoodie/i.test(p.pt + ' ' + p.t)) return false   // winter copies also sit in the bottoms collections
    if (t.kind === 'coll') return /dress/.test(t.match) || !/dress/i.test(p.pt)   // the tab's own collection = every family; dresses only on the Dresses tab
    if (t.kind === 'type') return p.pt.toLowerCase().includes(t.match)
    if (!codesOn) return false
    if (/dress/i.test(p.pt)) return false
    return !!t.codes[p.sc!] || p.tags!.some(x => t.codes[x])
  })
  inTab.sort(rankSort)
  if (t.extra) inTab.sort((a, b) => (/^unisex\s/i.test(a.t || '') ? 1 : 0) - (/^unisex\s/i.test(b.t || '') ? 1 : 0))   // gender copies first, Unisex after
  // = dhv2-home-shop.js pick(): two style codes with the same product name show once, first in rank wins
  // (owner 15 Dec: Women tab showed 3 "Wide Leg Pant" cards, SDBWLP + SDBWP + SDWLP)
  const seenPt = new Set<string>()
  let fams = families(inTab, 0).filter(p => {
    let k = String(p.pt || p.t || '').toLowerCase().replace(/^\s*(women|men|unisex)('s)?\s+/, '').trim()
    if (/^\s*unisex\b/i.test(p.t || '')) k += '|u'
    return seenPt.has(k) ? false : (seenPt.add(k), true)
  })
  // = dhv2-home-shop.js: Linen Blend styles with 20+ pieces move up to card 4 (only up, never down)
  const lb = fams.filter((p, i) => i > 3 && /linen blend/i.test(p.pt || p.t || '') && p.inv! >= 20)
  if (lb.length) { const rest = fams.filter(p => !lb.includes(p)); fams = [...rest.slice(0, 3), ...lb, ...rest.slice(3)] }
  return limit > 0 ? fams.slice(0, limit) : fams
}

/** = sections/pick-any-bundle-v2.liquid genderOf, title first. */
function genderOf(title: string, family: string) {
  const t = title.toLowerCase()
  if (/\bwomen\b/.test(t)) return 'women'
  if (/\bmen\b/.test(t)) return 'men'
  if (/\b(unisex|oversized)\b/.test(t)) return 'both'
  if (/(^|-)women(-|$)/.test(family)) return 'women'
  if (/(^|-)men(-|$)/.test(family)) return 'men'
  return 'women'
}

interface SfPack {
  title: string; handle: string; availableForSale: boolean; featuredImage: { url: string } | null
  priceRange: { minVariantPrice: { amount: string } }; compareAtPriceRange: { minVariantPrice: { amount: string } } | null
  bp: { reference: { handle?: string } | null } | null; cfg: { reference: { f1: { value: string } | null } | null } | null
}
/** Pick Any N bundles that can actually be bought: tagged 'pick any N page', titled "Pick Any N…",
 *  combo_config set (the cart transform reads it) and sellable. */
async function loadPack(n: number): Promise<Card[]> {
  const re = new RegExp('^pick any ' + n + '\\b', 'i'), tag = `pick any ${n} page`
  const d = await gql<{ products: { nodes: SfPack[] } | null }>(
    `{ products(first: 100, query: "tag:'${tag}'") { nodes { title handle availableForSale featuredImage { url(transform: { maxWidth: 440 }) }`
    + ' priceRange { minVariantPrice { amount } } compareAtPriceRange { minVariantPrice { amount } }'
    + ' bp: metafield(namespace: "custom", key: "base_product") { reference { ... on Product { handle } } }'
    + ' cfg: metafield(namespace: "custom", key: "combo_config") { reference { ... on Metaobject { f1: field(key: "color_size_1") { value } } } } } } }')
  const out: Card[] = []
  for (const p of d.products?.nodes ?? []) {
    const lines = (p.cfg?.reference?.f1?.value || '').split('\n').filter(l => l.includes('|'))
    if (!re.test(p.title) || !lines.length || p.availableForSale === false) continue
    const fam = p.bp?.reference?.handle || lines[0].split('|').pop()!.trim()
    const price = parseFloat(p.priceRange.minVariantPrice.amount || '0'), cmp = parseFloat(p.compareAtPriceRange?.minVariantPrice.amount || '0')
    out.push({ h: p.handle, t: p.title, pt: p.title.replace(/^(pick|buy) any \d\s*/i, ''), g: genderOf(p.title, fam), img: p.featuredImage ? p.featuredImage.url : '', price, cmp: cmp > price ? cmp : 0, sz: '', bundle: true })
  }
  return out
}

const STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.7 6.2 6.8.5-5.2 4.4 1.6 6.6L12 16.7 6.1 20.3l1.6-6.6L2.5 9.3l6.8-.5z"/></svg>'
/** = card() in dhv2-home-shop.js; the server-rendered cards must be the markup the page would draw. */
function card(p: Card, badge: string) {
  const off = p.cmp > p.price ? Math.round((p.cmp - p.price) / p.cmp * 100) : 0, r = p.r ?? 0, sibs = (p.sibs ?? []) as { h: string; img: string }[]
  let st = ''
  if (r > 0) for (let i = 1; i <= 5; i++) st += '<span' + (i <= Math.round(r) ? ' class="on"' : '') + '>' + STAR + '</span>'
  const label = String(p.pt || p.t).replace(/^\s*(women|men)('s)?\s+/i, '')   // Unisex kept so it reads apart from the gender copy
  return '<a class="p-card" href="/products/' + encodeURIComponent(p.h) + '"' + (p.bundle ? '' : ' data-sc="' + esc(p.sc) + '" data-rank="' + p.rank + '" data-inv="' + p.inv + '"') + '>'
    + '<div class="p-img-box">' + (p.img ? '<div class="p-car"' + (sibs.length ? ' data-lazy="' + esc(sibs.map(q => q.h + '^' + cdn(q.img, 440)).join('|')) + '"' : '') + '><img src="' + esc(cdn(p.img, 440)) + '" loading="lazy" decoding="async" alt="' + esc(p.t) + '" width="440" height="587"></div>' : '')
    + (sibs.length ? '<span class="p-bar" aria-hidden="true"><span style="width:' + Math.round(100 / (sibs.length + 1)) + '%"></span></span>' : '')
    + (badge ? '<span class="dhs-badge ' + (badge === 'NEW' ? 'is-new' : 'is-best') + '">' + esc(badge) + '</span>' : '')
    + ((p.ncol! > 1 || p.sz) ? '<div class="dwn-meta"><span>' + (p.ncol! > 1 ? p.ncol + '+ colors' : '') + '</span><span>' + esc(p.sz || '') + '</span></div>' : '') + '</div>'
    + '<div class="dws-ptype">' + esc(label) + '</div>'
    + '<div class="p-price-row"><span class="p-price">₹ ' + inr.format(p.price) + '</span>'
    + (p.cmp > p.price ? '<span class="p-compare">₹ ' + inr.format(p.cmp) + '</span>' : '') + (off > 0 ? '<span class="p-off">' + off + '% OFF</span>' : '') + '</div>'
    + (st ? '<div class="dwn-rate"><span class="dwn-stars">' + st + '</span><b>' + r.toFixed(1) + '</b>' + (p.rn ? '<span class="dwn-cnt">(' + p.rn + ')</span>' : '') + '</div>' : '')
    + '</a>'
}

// ── What changed ─────────────────────────────────────────────────────────────────────────────

/** Cards a phone sees before scrolling (= the server-rendered 6). Rank moves further down are mostly
 *  one card entering above pushing the rest along, so only moves that touch this window are listed. */
const TOP = 6
const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`
const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase())
const idOf = (c: Card) => (c.bundle ? c.h : c.sc!)
const styleOf = (c: Card, pk: string) => (c.bundle ? pk : String(c.pt || c.t).replace(/^\s*(women|men|unisex)('s)?\s+/i, ''))
const colourOf = (c: Card) => (c.bundle ? String(c.pt).replace(/^\s*(women|men|unisex)('s)?\s+/i, '') : titleCase(c.col || c.t))

/** One group per tab: a "move" for a style whose place changes inside the first TOP cards, or whose card
 *  now shows another colour (`was`); styles entering and leaving the tab go to added / removed. */
export function diffLists(before: Record<string, Card[]> | null, after: Record<string, Card[]>, who: Record<string, string>): SnapDiff {
  const diff: SnapDiff = { page: { title: 'Home · Shop tabs (Dhanteras)' }, unit: 'card', beforeCount: 0, afterCount: 0, added: [], removed: [], genders: [] }
  for (const [key, list] of Object.entries(after)) {
    const prev = before?.[key] ?? [], pk = key.startsWith('pick') ? `Pick Any ${key[4]}` : ''
    const was = new Map(prev.map((c, i) => [idOf(c), { c, at: i + 1 }]))
    const now = new Set(list.map(idOf))
    const moves: SnapMove[] = [], added: string[] = []
    list.forEach((c, i) => {
      const b = was.get(idOf(c)), to = i + 1, name = `${colourOf(c)} ${styleOf(c, pk)}`
      if (!b) { added.push(name); return }
      const recoloured = !c.bundle && b.c.h !== c.h
      if (recoloured || (b.at !== to && (b.at <= TOP || to <= TOP))) {
        moves.push({ id: `${key}:${idOf(c)}`, img: c.img, colour: colourOf(c), style: styleOf(c, pk), from: b.at, to, ...(recoloured ? { was: colourOf(b.c) } : {}) })
      }
    })
    const gone = prev.filter(c => !now.has(idOf(c))).map(c => `${colourOf(c)} ${styleOf(c, pk)}`)
    const riser = moves.find(m => m.to < m.from), swap = moves.find(m => m.was)
    const said = [
      riser && `${riser.colour} ${riser.style} moves up to No. ${riser.to} (was No. ${riser.from})`,
      swap && `${swap.style} now shows ${swap.colour} instead of ${swap.was}${moves.filter(m => m.was).length > 1 ? ` (+${moves.filter(m => m.was).length - 1} more colour change)` : ''}`,
      added.length && `${added.length} new: ${added.slice(0, 3).join(', ')}${added.length > 3 ? '…' : ''}`,
      gone.length && `${plural(gone.length, 'style')} left`,
    ].filter(Boolean)
    diff.genders.push({
      gender: who[key] ?? key, count: list.length, reordered: false, moves,
      subline: !prev.length ? `First snapshot · ${plural(list.length, 'card')}`
        : said.length ? `${said.join('. ')}.` : `Same ${plural(list.length, 'card')} in the same order and colours.`,
    })
    diff.beforeCount += prev.length; diff.afterCount += list.length
    diff.added.push(...added.map(x => `${who[key] ?? key}: ${x}`))
    diff.removed.push(...gone.map(x => `${who[key] ?? key}: ${x}`))
  }
  return diff
}

/** Build both files and the diff against the snapshot now on the theme. Pure read + compute; the
 *  caller decides whether to write them. */
export async function buildDhv2Home(readFile: ReadThemeFile): Promise<ThemeSnapshot> {
  const indexJson = await readFile('templates/index.json')
  if (indexJson == null) throw new Error('templates/index.json not found on the theme')
  const st = sectionSettings(indexJson)
  const { tabs, best } = parseTabs(st.tabs)
  const limit = +st.limit || 0
  const t0 = Date.now()

  // One fetch per collection / pack size, shared by every tab that uses it (the page's sessionStorage cache).
  const colls = new Map<string, Promise<Card[]>>(), packs = new Map<number, Promise<Card[]>>()
  const coll = (h: string) => { if (!colls.has(h)) colls.set(h, loadColl(h)); return colls.get(h)! }
  const pack = (n: number) => { if (!packs.has(n)) packs.set(n, loadPack(n)); return packs.get(n)! }

  async function liveList(g: Gender, t: Tab, pk: number) {
    const list = t.kind === 'pick'
      ? (await pack(pk)).filter(p => p.g === g || p.g === 'both')
      : pick(t, dedupe([...await coll(t.kind === 'coll' ? t.match : (g === 'men' ? st.men_collection : st.women_collection)), ...(t.extra ? await coll(t.extra) : [])]), limit, g)
    return list.map(p0 => {
      const p = { ...p0 }
      p.b = p.bundle ? '' : ((t.isNew[p.sc!] || (p.tags ?? []).some(x => t.isNew[x])) ? 'NEW' : (best[g] && (p.tags ?? []).includes(best[g]) ? 'BEST SELLER' : ''))
      delete p.tags
      if (p.sibs) p.sibs = (p.sibs as Card[]).map(q => ({ h: q.h, img: q.img }))
      return p
    })
  }

  // Keys follow tab order (the browser build wrote them in whichever order its fetches finished).
  const jobs: Promise<[string, Card[]]>[] = [], who: Record<string, string> = {}
  for (const g of ['women', 'men'] as Gender[]) tabs[g].forEach((t, ti) => {
    for (const pk of t.kind === 'pick' ? [2, 3] : [0]) {
      const key = t.kind === 'pick' ? `pick${pk}|${g}` : `${g}|${ti}`
      who[key] = `${g === 'men' ? 'Men' : 'Women'} · ${t.label}${t.kind === 'pick' ? ` · Pick Any ${pk}` : ''}`
      jobs.push(liveList(g, t, pk).then(l => [key, l]))
    }
  })
  const lists = Object.fromEntries(await Promise.all(jobs))

  const counts = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length]))
  if (!counts['women|0'] || Object.values(counts).some(c => c === 0)) throw new Error(`Empty list — refusing to publish: ${JSON.stringify(counts)}`)

  const bar = tabs.women.map((t, i) => '<button type="button" role="tab" class="dhs-tab' + (i === 0 ? ' is-active' : '') + '" data-i="' + i + '">' + esc(t.label) + '</button>').join('')
  const ssr = lists['women|0'].slice(0, 6).map(p => card(p, p.b!)).join('')
  const snippet = `{%- comment -%} GENERATED ${new Date(t0).toISOString()} by Product Lister (web/lib/dhv2-home-snap.ts, nightly) — WOMEN tab bar + first 6 WOMEN · Top Wear cards for sections/dhv2-home-shop.liquid (same ranking as assets/dhv2-home-snap.json). Do not edit by hand. {%- endcomment -%}\n`
    + `{%- if part == 'bar' -%}${bar}{%- else -%}${ssr}{%- endif -%}\n`

  let before: Record<string, Card[]> | null = null
  try { before = JSON.parse((await readFile(SNAP_FILE)) || 'null')?.lists ?? null } catch { /* unreadable = first snapshot */ }

  return { files: { [SNAP_FILE]: JSON.stringify({ t: t0, lists }), [FIRST_FILE]: snippet }, counts, diff: diffLists(before, lists, who) }
}
