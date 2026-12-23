import { retryShopify5xx, type ShopifyClient } from './shopify-client'

type Ranks = { raw: Record<string, [number, number, number?]>; eligible: Set<string> }
type Member = {
  id: string; title: string; productType: string; tags: string[]; status: string; onlineStoreUrl: string | null
  category: { value: string } | null; color: { value: string } | null
  images: { nodes: { url: string }[] }
}
type Page = { nodes: Member[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } }
const query = `query($handle:String!,$c:String){
  collectionByHandle(handle:$handle){products(first:100,after:$c){
    pageInfo{hasNextPage endCursor}
    nodes{id title productType tags status onlineStoreUrl
      category:metafield(namespace:"custom",key:"category_filter_name"){value}
      color:metafield(namespace:"custom",key:"product_variant_name"){value}
      images(first:1){nodes{url}}
    }
  }}
}`

function category(p: Member) {
  const label = p.category?.value.trim()
  if (label) return label
  let title = p.title.replace(/\b(women's|men's|womens|mens|women|men|unisex)\b/gi, ' ')
  const color = p.color?.value.trim()
  if (color) title = title.replace(new RegExp('\\b' + color.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'), ' ')
  return title.replace(/\s+/g, ' ').trim() || p.productType.trim() || 'Other'
}

type Pick = { id: string; sales: number; stock: number; image: string }
type Family = { slug: string; label: string; top: number; bottom: number; sales: number; stock: number; picks: Pick[] }
const order = (a: Pick | Family, b: Pick | Family) => b.sales - a.sales || b.stock - a.stock

async function collect(client: ShopifyClient, ranks: Ranks, handle: 'women-shop-all' | 'men' | 'shop-all-men-2') {
  const gender = handle === 'women-shop-all' ? 'women' : 'men'
  const families = new Map<string, Family>()
  const seen = new Set<string>()
  let c: string | null = null
  for (;;) {
    const data = await retryShopify5xx(() => client.graphql<{ collectionByHandle: { products: Page } | null }>(query, { handle, c }))
    if (handle === 'shop-all-men-2' && !c && data.collectionByHandle === null) return null
    const page: Page | undefined = data.collectionByHandle?.products
    if (!page?.nodes.length) throw Error('Missing roundels page: ' + handle)
    for (const p of page.nodes) {
      const id = p.id.split('/').pop()!
      if (seen.has(id)) throw Error('Duplicate roundels product ' + id)
      seen.add(id)
      const tags = p.tags.map(t => t.trim().toLowerCase())
      if (p.status !== 'ACTIVE' || !p.onlineStoreUrl || tags.includes('ab-hide')) continue
      if (!ranks.raw[id]) throw Error('Missing rank90 for ' + id)
      const label = category(p)
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'cat'
      const f: Family = families.get(slug) ?? { slug, label, top: 0, bottom: 0, sales: 0, stock: 0, picks: [] }
      families.set(slug, f)
      // Match shop-all: tag votes precede the size gate. Section hides stay in Liquid.
      if (tags.includes(gender + ' topwear')) f.top++
      if (tags.includes(gender + ' bottomwear')) f.bottom++
      if (!ranks.eligible.has(id)) continue
      const [sales, stock] = ranks.raw[id]
      f.sales += sales
      f.stock += stock
      f.picks.push({ id, sales, stock, image: p.images.nodes[0]?.url })
    }
    if (page.pageInfo.hasNextPage === false) break
    c = page.pageInfo.endCursor
    if (!c) throw Error('Missing roundels cursor: ' + handle)
  }
  const groups = [...families.values()].filter(f => f.picks.length > 1).sort(order)
  if (!groups.length) throw Error('Empty roundels: ' + handle)
  const ids: Record<string, string[]> = {}
  const cards = groups.map(({ slug, label, top, bottom, picks }) => {
    picks.sort(order)
    ids[slug] = picks.map(p => p.id)
    const image = picks[0].image
    if (!/^https:\/\/cdn\.shopify\.com\//.test(image)) throw Error('Invalid gallery image for ' + picks[0].id)
    return { slug, label, image, group: !top && !bottom ? '' : bottom > top ? 'bottom' : 'top' }
  })
  return { cards, ids, members: seen.size }
}

export async function buildRoundels90(client: ShopifyClient, ranks: Ranks) {
  const women = await collect(client, ranks, 'women-shop-all')
  const men = await collect(client, ranks, 'men')
  if (!women || !men) throw Error('Missing required roundels collection')
  const men2 = await collect(client, ranks, 'shop-all-men-2')
  return {
    snapshot: { women: women.cards, men: men.cards, men2: men2?.cards },
    ids: { women: women.ids, men: men.ids, men2: men2?.ids },
    members: { women: women.members, men: men.members, men2: men2?.members },
  }
}

export async function syncRoundels90(client: ShopifyClient, ranks: Ranks, createOnly = false) {
  const { shop } = await retryShopify5xx(() => client.graphql<{ shop: {
    id: string; myshopifyDomain: string; metafield: { value: string; compareDigest: string } | null
  } }>('{shop{id myshopifyDomain metafield(namespace:"custom",key:"roundels90"){value compareDigest}}}'))
  if (shop.myshopifyDomain !== 'saadaa-design.myshopify.com') throw Error('Unexpected roundels shop')
  if (createOnly && shop.metafield) throw Error('roundels90 already exists')
  const { snapshot, members } = await buildRoundels90(client, ranks)
  if (!snapshot.men2 && shop.metafield && JSON.parse(shop.metafield.value).men2)
    throw Error('Previously available shop-all-men-2 missing')
  const value = JSON.stringify(snapshot)
  const written = shop.metafield?.value !== value
  if (written) {
    const m = { ownerId: shop.id, namespace: 'custom', key: 'roundels90', type: 'json', value,
      compareDigest: shop.metafield?.compareDigest ?? null }
    const { metafieldsSet } = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
      'mutation($m:MetafieldsSetInput!){metafieldsSet(metafields:[$m]){userErrors{message}}}', { m })
    if (metafieldsSet.userErrors.length) throw Error(metafieldsSet.userErrors.map(e => e.message).join('; '))
  }
  return { written, members, women: snapshot.women.length, men: snapshot.men.length, men2: snapshot.men2?.length }
}
