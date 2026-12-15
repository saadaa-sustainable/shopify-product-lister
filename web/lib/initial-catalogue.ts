import { gzipSync } from 'node:zlib'
import type { ShopifyClient } from './shopify-client'
import { STOREFRONT_TOKEN } from './subpage-snapshots'
import plan from './initial-queries.json'

// Only fixed, anonymous catalogue reads from reviewed theme code. No shopper context.
export async function catalogue(version: string, first: string) {
  if (!/^20\d\d-\d\d$/.test(version) || !first.startsWith('{') || !/\bproducts\(first:/.test(first)
    || /mutation|customer|password|checkout|accessToken|buyerIdentity|cart\b/i.test(first)) throw Error('Unexpected query')
  let query = first
  const records: [string, string, string][] = []
  for (let page = 0; page < 10; page++) {
    const r = await fetch('https://saadaa-design.myshopify.com/api/' + version + '/graphql.json', {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': STOREFRONT_TOKEN },
      body: JSON.stringify({ query }),
    })
    if (!r.ok) throw Error('Storefront ' + r.status)
    const json = await r.json()
    const alias = /^\{\s*(?:b\d+_)?t\d+: products\(/.test(first)
    const products: { nodes?: unknown[], edges?: unknown[], pageInfo?: {hasNextPage:boolean,endCursor:string} } = alias ? { nodes: Object.values(json.data ?? {}).flatMap((x: any) => x?.edges ?? []) }
      : json.data?.collection?.products ?? json.data?.products
    if (json.errors?.length || !(products?.nodes ?? products?.edges)?.length) {
      if (!page) throw Error('Empty or invalid catalogue')
      break
    }
    records.push([version, query, JSON.stringify({ data: json.data })])
    const info = products.pageInfo
    if (!info?.hasNextPage || !info.endCursor) break
    query = first.replace(/products\(first: (\d+)/, (_, n) =>
      'products(first: ' + (n === '40' ? '100' : n) + ', after: ' + JSON.stringify(info.endCursor))
    if (query === first || records.some(row => row[1] === query)) break
  }
  // Keep the first responses if a large catalogue would inflate the document.
  while (records.length) {
    const payload = gzipSync(JSON.stringify(records), { level: 6 }).toString('base64')
    if (payload.length <= 220000) return payload
    records.pop()
  }
  throw Error('Catalogue exceeds inline budget')
}

type Field = { value: string; compareDigest: string } | null
export async function syncInitial(client: ShopifyClient, dry = false) {
  const { shop } = await client.graphql<{shop:{id:string;myshopifyDomain:string}}>('{shop{id myshopifyDomain}}')
  if (shop.myshopifyDomain !== 'saadaa-design.myshopify.com') throw Error('Unexpected shop')
  const queue = Object.entries(plan)
  let written = 0, ready = 0
  const errors: string[] = []
  async function worker() {
    while (queue.length) {
      const [key, [version, query]] = queue.shift()!
      try {
        const value = await catalogue(version, query)
        ready++
        if (dry) continue
        const chunks = value.match(/.{1,56000}/g)!
        const keys = [key, ...chunks.map((_, i) => key + '_' + i)]
        const fields = keys.map((k,i) => 'f' + i + ':metafield(namespace:"custom",key:"' + k + '"){value compareDigest}').join(' ')
        const old = (await client.graphql<{shop:Record<string,Field>}>('{shop{' + fields + '}}')).shop
        const stamp = JSON.stringify({ n: chunks.length, t: Date.now() })
        const input = [stamp, ...chunks].flatMap((v,i) => old['f'+i]?.value === v ? [] : [{
          ownerId: shop.id, namespace:'custom', key:keys[i], type:i ? 'multi_line_text_field' : 'json',
          value:v, compareDigest:old['f'+i]?.compareDigest ?? null,
        }])
        const res = await client.graphql<{metafieldsSet:{userErrors:{message:string}[]}}>(
          'mutation($m:[MetafieldsSetInput!]!){metafieldsSet(metafields:$m){userErrors{message}}}', {m:input})
        if (res.metafieldsSet.userErrors.length) throw Error('Metafield validation failed')
        written++
      } catch (e) {
        errors.push(key + ': ' + (e instanceof Error && /^(Empty or invalid catalogue|Storefront \d+|Metafield validation failed|Catalogue exceeds inline budget)$/.test(e.message) ? e.message : 'Sync failed'))
      }
    }
  }
  await Promise.all([worker(),worker(),worker()])
  return { ready, written, errors }
}
