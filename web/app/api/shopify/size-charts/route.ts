import { NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import { runIdFrom } from '@/lib/nightly-tasks'
import {
  SEED_FILE, SEED_SIZE_LIMIT, DRAFTS_METAFIELD,
  parseSeed, serialiseSeed, validateChart, ruleTerm,
  type ChartMap, type ChartTable, type ChartRule, type MatchMode,
} from '@/lib/size-charts'
import {
  HISTORY_METAFIELD, appendEntry, describe,
  type HistoryMap, type HistoryAction,
} from '@/lib/size-chart-history'

export const runtime = 'nodejs'

export interface ChartRow {
  id: string
  name: string | null
  note: string | null
  headers: string[]
  sizes: string[]
  table: ChartTable
  rules: ChartRule[]
  match: MatchMode
  updatedAt: string | null
  /** ACTIVE products whose metafield points at this chart. */
  products: number
  /** Unpublished products pointing at it — assigned, just not live yet. */
  productsDraft: number
  /** An unpublished edit is waiting for this chart. */
  hasDraft: boolean
  /** Set when the chart is gone from the theme and only its history remains. */
  deleted?: { at: string; by: string } | null
}

interface ProductNode { id: string; title: string; handle: string; productType: string; status: string; featuredImage: { url: string } | null; metafield: { value: string } | null }
type DraftEntry = ChartTable & { rules?: ChartRule[]; match?: MatchMode }
type DraftMap = Record<string, DraftEntry>

/* Drafts are included on purpose. A chart whose products are all unpublished is still assigned —
   counting ACTIVE only made it read as "Unassigned", which is how SDLCT looked with 5 draft
   products pointing straight at it. The two counts stay separate so the headline stats keep
   meaning "live on the storefront". */
const PRODUCTS_WITH_CHART_ID = `
  query($a: String) {
    products(first: 250, after: $a, query: "status:ACTIVE OR status:DRAFT") {
      pageInfo { hasNextPage endCursor }
      nodes { id title handle productType status featuredImage { url } metafield(namespace: "custom", key: "data_sizing_id_kiwi") { value } }
    }
  }`

async function allProducts(client: ShopifyClient): Promise<ProductNode[]> {
  const out: ProductNode[] = []
  let cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: ProductNode[] } } =
      await client.graphql(PRODUCTS_WITH_CHART_ID, { a: cursor })
    out.push(...d.products.nodes)
    if (!d.products.pageInfo.hasNextPage) break
    cursor = d.products.pageInfo.endCursor
  }
  return out
}

/** Every distinct value, not the first page of them.
 *  These connections cap at 250 per request and cut alphabetically, so a single page silently
 *  drops the tail — the tag SDAS sat past the cut while SDAFD and SDALP did not, which would have
 *  told the editor that a tag on six live products does not exist. */
async function allDistinct(client: ShopifyClient, field: 'productTags' | 'productTypes' | 'productVendors'): Promise<string[]> {
  const out: string[] = []
  let cursor: string | null = null
  for (let page = 0; page < 12; page++) {
    const d: Record<string, { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: string[] }> =
      await client.graphql(
        `query($a: String) { ${field}(first: 250, after: $a) { pageInfo { hasNextPage endCursor } nodes } }`,
        { a: cursor })
    const conn = d[field]
    out.push(...conn.nodes)
    if (!conn.pageInfo.hasNextPage) break
    cursor = conn.pageInfo.endCursor
  }
  return out
}

async function shopId(client: ShopifyClient): Promise<string> {
  const d = await client.graphql<{ shop: { id: string } }>(`{ shop { id } }`)
  return d.shop.id
}

/** Products that will never carry a size chart — bundles, bags, gift boxes. Kept out of the
 *  "Without a chart" count so the number means "still to do" instead of a permanent 22. */
const EXEMPT_METAFIELD = { namespace: 'custom', key: 'size_chart_exempt', type: 'json' } as const

async function readExempt(client: ShopifyClient): Promise<string[]> {
  const d = await client.graphql<{ shop: { metafield: { value: string } | null } }>(
    `{ shop { metafield(namespace: "${EXEMPT_METAFIELD.namespace}", key: "${EXEMPT_METAFIELD.key}") { value } } }`)
  const raw = d.shop.metafield?.value
  if (!raw) return []
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [] } catch { return [] }
}

async function writeExempt(client: ShopifyClient, ids: string[]): Promise<void> {
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: await shopId(client), ...EXEMPT_METAFIELD, value: JSON.stringify([...new Set(ids)]) }] })
  const errs = d.metafieldsSet.userErrors
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
}

/** Storefront product links, so a chart can be checked where shoppers see it. */
function storeBase(): string {
  return `https://${process.env.SHOPIFY_STOREFRONT_DOMAIN || 'saadaa.in'}/products/`
}

async function readDrafts(client: ShopifyClient): Promise<DraftMap> {
  const d = await client.graphql<{ shop: { metafield: { value: string } | null } }>(
    `{ shop { metafield(namespace: "${DRAFTS_METAFIELD.namespace}", key: "${DRAFTS_METAFIELD.key}") { value } } }`)
  const raw = d.shop.metafield?.value
  if (!raw) return {}
  try { return JSON.parse(raw) as DraftMap } catch { return {} }
}

async function writeDrafts(client: ShopifyClient, drafts: DraftMap): Promise<void> {
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: await shopId(client), ...DRAFTS_METAFIELD, value: JSON.stringify(drafts) }] })
  const errs = d.metafieldsSet.userErrors
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
}

async function readHistory(client: ShopifyClient): Promise<HistoryMap> {
  const d = await client.graphql<{ shop: { metafield: { value: string } | null } }>(
    `{ shop { metafield(namespace: "${HISTORY_METAFIELD.namespace}", key: "${HISTORY_METAFIELD.key}") { value } } }`)
  const raw = d.shop.metafield?.value
  if (!raw) return {}
  try { return JSON.parse(raw) as HistoryMap } catch { return {} }
}

async function writeHistory(client: ShopifyClient, history: HistoryMap): Promise<void> {
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: await shopId(client), ...HISTORY_METAFIELD, value: JSON.stringify(history) }] })
  const errs = d.metafieldsSet.userErrors
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
}

/** Before/after snapshots are kept for publishes only — a draft save is not a change to the site,
 *  and storing a full table on every keystroke-level save would blow the metafield budget. */
async function record(
  client: ShopifyClient, chartId: string,
  entry: { by: string; action: HistoryAction; before?: ChartTable | null; after?: ChartTable | null; changes?: string[]; products?: { id: string; title: string; adminUrl?: string | null; image?: string | null }[] },
): Promise<void> {
  try {
    const history = await readHistory(client)
    await writeHistory(client, appendEntry(history, chartId, entry))
  } catch { /* history is a nicety; never fail the actual edit over it */ }
}

async function setProductMetafields(
  client: ShopifyClient,
  entries: { ownerId: string; namespace: string; key: string; type: string; value: string }[],
): Promise<void> {
  for (let i = 0; i < entries.length; i += 25) {
    const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
      `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
      { m: entries.slice(i, i + 25) })
    const errs = d.metafieldsSet.userErrors
    if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
  }
}

/** Take a chart off every product that carries it, so a deleted chart disappears from the PDP too. */
async function unstampProducts(client: ShopifyClient, chartId: string): Promise<{ id: string; title: string; image: string | null }[]> {
  const hit = (await allProducts(client))
    .filter(p => (p.metafield?.value ?? '').trim() === chartId)
    .map(p => ({ id: p.id, title: p.title, image: p.featuredImage?.url ?? null }))
  const ids = hit.map(p => p.id)
  for (let i = 0; i < ids.length; i += 25) {
    const d = await client.graphql<{ metafieldsDelete: { userErrors: { message: string }[] } }>(
      `mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }`,
      { m: ids.slice(i, i + 25).flatMap(ownerId => [
        { ownerId, namespace: 'custom', key: 'data_sizing_id_kiwi' },
        { ownerId, namespace: 'custom', key: 'size_chart_json' },
      ]) })
    const errs = d.metafieldsDelete.userErrors
    if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
  }
  return hit
}

interface RawProduct { id: string; title: string; handle?: string; status?: string; featuredImage: { url: string } | null; options?: { name: string; values: string[] }[] }
interface MatchedProduct { id: string; title: string; handle: string; image: string | null; sizes: string[] }
/** Carries the size option values too, so the editor can flag sizes the chart is missing. */
const lite = (p: RawProduct): MatchedProduct => ({
  id: p.id, title: p.title, handle: p.handle ?? '', image: p.featuredImage?.url ?? null,
  sizes: (p.options ?? []).filter(o => /size/i.test(o.name)).flatMap(o => o.values),
})

/** A product belongs to one chart. These are the matched products already carrying a different
 *  chart — the editor shows them in red and publish/apply refuse until the overlap is resolved. */
async function conflictsFor(client: ShopifyClient, chartId: string, matched: { id: string; title: string }[]) {
  if (!matched.length) return []
  const owner = new Map((await allProducts(client)).map(p => [p.id, (p.metafield?.value ?? '').trim()]))
  const hits = matched.filter(p => owner.get(p.id) && owner.get(p.id) !== chartId)
  if (!hits.length) return []
  let names: Record<string, { name?: string }> = {}
  try { names = await readSeed(client, (await mainTheme(client)).id) as Record<string, { name?: string }> } catch { /* names are a nicety */ }
  const base = adminBase()
  return hits.map(p => {
    const cid = owner.get(p.id)!
    return { id: p.id, title: p.title, chartId: cid, chartName: names[cid]?.name || cid, adminUrl: base ? base + p.id.split('/').pop() : null }
  })
}

/** Each product carries its own copy of the table so the PDP renders without a fetch. */
async function restampProducts(client: ShopifyClient, chartId: string, table: ChartTable): Promise<number> {
  const ids = (await allProducts(client))
    .filter(p => (p.metafield?.value ?? '').trim() === chartId)
    .map(p => p.id)
  const value = JSON.stringify(table)
  await setProductMetafields(client, ids.map(ownerId => ({
    ownerId, namespace: 'custom', key: 'size_chart_json', type: 'json', value,
  })))
  return ids.length
}

async function readSeed(client: ShopifyClient, themeId: string): Promise<ChartMap> {
  const bodies = await readThemeFiles(client, themeId, [SEED_FILE])
  const raw = bodies.get(SEED_FILE)
  if (!raw) throw new Error(`${SEED_FILE} not found on the published theme`)
  return parseSeed(raw)
}

/** The PDP renders from each product's own copy, so a product can silently fall out of step with
 *  the published chart — a hand-edit in Shopify, a half-finished batch, a publish that raced an edit.
 *  This finds those, and resync repairs them. */
async function findDrift(client: ShopifyClient, charts: ChartMap): Promise<{ id: string; title: string; chartId: string; reason: string }[]> {
  const out: { id: string; title: string; chartId: string; reason: string }[] = []
  let cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: {
      id: string; title: string
      chartId: { value: string } | null
      copy: { value: string } | null
    }[] } } = await client.graphql(
      `query($a: String) {
         products(first: 250, after: $a, query: "status:ACTIVE") {
           pageInfo { hasNextPage endCursor }
           nodes {
             id title
             chartId: metafield(namespace: "custom", key: "data_sizing_id_kiwi") { value }
             copy: metafield(namespace: "custom", key: "size_chart_json") { value }
           }
         }
       }`, { a: cursor })
    for (const p of d.products.nodes) {
      const cid = (p.chartId?.value ?? '').trim()
      if (!cid) continue
      const chart = charts[cid]
      if (!chart) { out.push({ id: p.id, title: p.title, chartId: cid, reason: 'chart is not in the file' }); continue }
      if (!p.copy?.value) { out.push({ id: p.id, title: p.title, chartId: cid, reason: 'no copy on the product' }); continue }
      let same = false
      try {
        const copy = JSON.parse(p.copy.value)
        same = JSON.stringify(copy.headers) === JSON.stringify(chart.headers)
          && JSON.stringify(copy.rows) === JSON.stringify(chart.rows)
      } catch { same = false }
      if (!same) out.push({ id: p.id, title: p.title, chartId: cid, reason: 'copy differs from the published chart' })
    }
    if (!d.products.pageInfo.hasNextPage) break
    cursor = d.products.pageInfo.endCursor
  }
  return out
}

/** Products a rule set selects. Tags/types/vendors go through search; collections and single
 *  products resolve by handle. ANY unions the sets, ALL intersects them. */
/** admin.shopify.com wants the store handle, which is the myshopify subdomain. */
/** History names the products it touched; the admin link is what makes the name useful. */
function withAdmin<T extends { id: string }>(list: T[]): (T & { adminUrl: string | null })[] {
  const base = adminBase()
  return list.map(p => ({ ...p, adminUrl: base ? base + p.id.split('/').pop() : null }))
}

function adminBase(): string {
  const store = (process.env.SHOPIFY_STORE ?? '').replace(/^https?:\/\//, '').replace(/\.myshopify\.com.*$/, '')
  return store ? `https://admin.shopify.com/store/${store}/products/` : ''
}

async function matchProducts(client: ShopifyClient, rules: ChartRule[], mode: MatchMode): Promise<MatchedProduct[]> {
  const sets: Map<string, MatchedProduct>[] = []

  for (const r of rules) {
    const found = new Map<string, MatchedProduct>()

    if (r.kind === 'collection') {
      let cursor: string | null = null
      for (;;) {
        const d: { collectionByHandle: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: RawProduct[] } } | null } =
          await client.graphql(
            `query($h: String!, $a: String) {
               collectionByHandle(handle: $h) {
                 products(first: 250, after: $a) {
                   pageInfo { hasNextPage endCursor }
                   nodes { id title handle status featuredImage { url } options { name values } }
                 }
               }
             }`, { h: r.value.trim(), a: cursor })
        const page = d.collectionByHandle?.products
        if (!page) break
        for (const p of page.nodes) {
          if (p.status === 'ACTIVE') found.set(p.id, lite(p))
        }
        if (!page.pageInfo.hasNextPage) break
        cursor = page.pageInfo.endCursor
      }
    } else if (r.kind === 'product') {
      const d = await client.graphql<{ productByHandle: RawProduct | null }>(
        `query($h: String!) { productByHandle(handle: $h) { id title handle status featuredImage { url } options { name values } } }`,
        { h: r.value.trim() })
      const p = d.productByHandle
      if (p && p.status === 'ACTIVE') found.set(p.id, lite(p))
    } else {
      const term = ruleTerm(r)
      if (!term) { sets.push(found); continue }
      const q = r.kind === 'all' ? 'status:ACTIVE' : `status:ACTIVE AND ${term}`
      let cursor: string | null = null
      for (;;) {
        const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: RawProduct[] } } =
          await client.graphql(
            `query($q: String!, $a: String) {
               products(first: 250, query: $q, after: $a) {
                 pageInfo { hasNextPage endCursor }
                 nodes { id title handle featuredImage { url } options { name values } }
               }
             }`, { q, a: cursor })
        for (const p of d.products.nodes) found.set(p.id, lite(p))
        if (!d.products.pageInfo.hasNextPage) break
        cursor = d.products.pageInfo.endCursor
      }
    }
    sets.push(found)
  }

  if (!sets.length) return []
  if (mode === 'all') {
    const [first, ...rest] = sets
    return [...first.values()].filter(p => rest.every(s => s.has(p.id)))
  }
  const union = new Map<string, MatchedProduct>()
  for (const s of sets) for (const [k, v] of s) union.set(k, v)
  return [...union.values()]
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const client = clientFromEnv()
  let theme
  try { theme = await mainTheme(client) } catch { return NextResponse.json({ error: 'No published theme found' }, { status: 502 }) }

  let charts: ChartMap
  try { charts = await readSeed(client, theme.id) } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
  }

  const [drafts, products] = await Promise.all([readDrafts(client), allProducts(client)])

  const byChart = new Map<string, number>()
  const byChartDraft = new Map<string, number>()
  let unassigned = 0
  let activeTotal = 0
  for (const p of products) {
    const isDraft = p.status !== 'ACTIVE'
    if (!isDraft) activeTotal++
    const v = (p.metafield?.value ?? '').trim()
    if (!v) { if (!isDraft) unassigned++; continue }
    const m = isDraft ? byChartDraft : byChart
    m.set(v, (m.get(v) ?? 0) + 1)
  }

  const ids = new Set([...Object.keys(charts), ...Object.keys(drafts)])
  /* Charts that were deleted live on in the history log; they are listed so a deletion can be
     seen and undone (restore = publish the last snapshot), not silently gone. */
  const history = await readHistory(client).catch(() => ({} as HistoryMap))
  const deletedRows: ChartRow[] = Object.entries(history)
    .filter(([hid, entries]) => !ids.has(hid) && entries[0]?.action === 'deleted')
    .map(([hid, entries]) => {
      const last = entries.find(e => e.after)?.after
      const table = last ? { headers: last.headers, rows: last.rows, name: last.name, note: last.note, rules: last.rules, match: last.match } as ChartTable : null
      return {
        id: hid, name: table?.name ?? null, note: table?.note ?? null,
        headers: table?.headers ?? [], sizes: Object.keys(table?.rows ?? {}), table: table ?? { headers: [], rows: {} },
        rules: table?.rules ?? [], match: table?.match ?? 'any', updatedAt: entries[0].at,
        products: 0, productsDraft: 0, hasDraft: false, deleted: { at: entries[0].at, by: entries[0].by },
      }
    })
  const rows: ChartRow[] = [...ids].map(id => {
    const live = charts[id] as DraftEntry | undefined
    const draft = drafts[id]
    const table = draft ?? live
    return {
      id,
      name: table?.name ?? null,
      note: table?.note ?? null,
      headers: table?.headers ?? [],
      sizes: Object.keys(table?.rows ?? {}),
      table: table ?? { headers: [], rows: {} },
      rules: draft?.rules ?? live?.rules ?? [],
      match: draft?.match ?? live?.match ?? 'any',
      updatedAt: draft?.updatedAt ?? live?.updatedAt ?? null,
      products: byChart.get(id) ?? 0,
      productsDraft: byChartDraft.get(id) ?? 0,
      hasDraft: !!draft,
    }
  }).sort((a, b) => Number(b.hasDraft) - Number(a.hasDraft) || b.products - a.products || a.id.localeCompare(b.id))
  rows.push(...deletedRows)

  /* Two live charts whose conditions carry the same term will fight over the same products; the
     list warns here instead of letting Publish fail with a conflict. */
  const ruleKey = (r: ChartRule) => r.kind === 'all' ? 'all products' : `${r.kind}:${r.value.trim().toLowerCase()}`
  const byRule = new Map<string, string[]>()
  for (const row of rows) {
    if (row.deleted) continue
    for (const r of row.rules) byRule.set(ruleKey(r), [...(byRule.get(ruleKey(r)) ?? []), row.id])
  }
  const overlaps: Record<string, { id: string; name: string; rule: string }[]> = {}
  for (const [rule, ids] of byRule) {
    if (ids.length < 2) continue
    for (const id of ids) {
      overlaps[id] = [...(overlaps[id] ?? []), ...ids.filter(x => x !== id).map(x => ({ id: x, name: rows.find(r => r.id === x)?.name || x, rule }))]
    }
  }

  const exempt = await readExempt(client).catch(() => [] as string[])
  const exemptSet = new Set(exempt)
  const uncoveredReal = products.filter(p => p.status === 'ACTIVE' && !(p.metafield?.value ?? '').trim() && !exemptSet.has(p.id)).length

  const dangling = [...byChart.keys()].filter(id => !(id in charts))
    .map(id => ({ id, products: byChart.get(id) ?? 0 }))

  return NextResponse.json({
    theme: theme.name,
    checkedAt: new Date().toISOString(),
    charts: rows,
    dangling,
    productsTotal: activeTotal,
    productsUnassigned: uncoveredReal,
    productsExempt: exempt.length,
    overlaps,
  })
}

export async function POST(req: Request) {
  /* The nightly job has no session; it presents CRON_SECRET instead and may only re-apply. */
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const user = sessionUser ?? { name: 'Nightly job', role: 'system' }

  const body = (await req.json()) as { action?: unknown; id?: unknown; table?: unknown; rules?: unknown; match?: unknown; kind?: unknown; q?: unknown; ids?: unknown; on?: unknown }
  const action = typeof body.action === 'string' ? body.action : 'save'
  const id = typeof body.id === 'string' ? body.id.trim() : ''
  const mode: MatchMode = body.match === 'all' ? 'all' : 'any'
  const rules = Array.isArray(body.rules)
    ? (body.rules as ChartRule[]).filter(r => r?.kind && typeof r.value === 'string' && r.value.trim())
    : []
  if (!id && action !== 'drift' && action !== 'resync' && action !== 'reapply' && action !== 'suggest' && action !== 'exempt' && action !== 'whichchart') return NextResponse.json({ error: 'Missing chart id' }, { status: 400 })


  if (isCron && action !== 'reapply') return NextResponse.json({ error: 'The scheduled job may only re-apply' }, { status: 403 })

  const client = clientFromEnv()

  /* suggest — the real values a condition can take, so nobody has to guess a tag's exact spelling.
     Read only. Tags, types and vendors come from Shopify's own distinct-value queries; collections
     and products are searched by title because there are too many to list. */
  if (action === 'suggest') {
    const kind = typeof body.kind === 'string' ? body.kind : ''
    const term = typeof body.q === 'string' ? body.q.trim() : ''
    try {
      if (kind === 'tag' || kind === 'type' || kind === 'vendor') {
        const field = kind === 'tag' ? 'productTags' : kind === 'type' ? 'productTypes' : 'productVendors'
        const values = await allDistinct(client, field)
        return NextResponse.json({ options: values.filter(Boolean).map(v => ({ value: v, label: v })) })
      }
      // Both carry a thumbnail and a count so the picker looks like Shopify's own resource list.
      //
      // A saved rule holds a handle, not a title, so the term has to be matched against the
      // handle as well — searching titles alone reported "no match" for every rule the editor
      // had itself written. The exact handle is sorted to the front so the hint reads off it.
      const byHandleFirst = <T extends { handle: string }>(nodes: T[]): T[] =>
        [...nodes].sort((a, b) => Number(b.handle === term) - Number(a.handle === term))

      if (kind === 'collection') {
        const d = await client.graphql<{ collections: { nodes: { handle: string; title: string; productsCount: { count: number } | null; image: { url: string } | null }[] } }>(
          `query($q: String) { collections(first: 100, query: $q, sortKey: TITLE) {
             nodes { handle title productsCount { count } image { url } } } }`,
          { q: term ? `(title:*${term}* OR handle:*${term}*)` : null })
        // The rule stores a handle; the editor shows the title, which is what people recognise.
        return NextResponse.json({ options: byHandleFirst(d.collections.nodes).map(c => ({
          value: c.handle, label: c.title, image: c.image?.url ?? null,
          detail: c.productsCount ? `${c.productsCount.count} products` : null,
        })) })
      }
      if (kind === 'product') {
        // Drafts are included: a chart is routinely set up on a product before it goes live,
        // and hiding drafts made those rules look broken.
        const d = await client.graphql<{ products: { nodes: { handle: string; title: string; status: string; featuredImage: { url: string } | null }[] } }>(
          `query($q: String) { products(first: 100, query: $q, sortKey: TITLE) {
             nodes { handle title status featuredImage { url } } } }`,
          { q: term ? `(title:*${term}* OR handle:*${term}*)` : 'status:ACTIVE' })
        return NextResponse.json({ options: byHandleFirst(d.products.nodes).map(c => ({
          value: c.handle, label: c.title, image: c.featuredImage?.url ?? null,
          detail: c.status === 'ACTIVE' ? null : c.status.toLowerCase(),
        })) })
      }
      return NextResponse.json({ options: [] })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not load suggestions' }, { status: 502 })
    }
  }

  /* uncovered — active products with no chart at all, so the gap is a list, not a number. */
  if (action === 'uncovered') {
    const base = adminBase()
    const exempt = new Set(await readExempt(client).catch(() => [] as string[]))
    const rows = (await allProducts(client))
      .filter(p => p.status === 'ACTIVE' && !(p.metafield?.value ?? '').trim() && !exempt.has(p.id))
      .map(p => ({ id: p.id, title: p.title, status: p.status, productType: p.productType || 'Uncategorised',
        image: p.featuredImage?.url ?? null, adminUrl: base ? base + p.id.split('/').pop() : null, storeUrl: storeBase() + p.handle }))
    return NextResponse.json({ count: rows.length, products: rows.slice(0, 250) })
  }

  /* exempt — mark products as never needing a chart (bundles, bags, gift boxes), or put them back. */
  if (action === 'exempt') {
    const ids = Array.isArray(body.ids) ? (body.ids as unknown[]).filter((x): x is string => typeof x === 'string') : []
    if (!ids.length) return NextResponse.json({ error: 'No products given' }, { status: 400 })
    const on = body.on !== false
    const current = await readExempt(client)
    await writeExempt(client, on ? [...current, ...ids] : current.filter(x => !ids.includes(x)))
    void logChange(user.name, user.role, on ? 'Marked as needing no size chart' : 'Size chart needed again', `${ids.length} product(s)`)
    return NextResponse.json({ ok: true })
  }

  /* whichchart — "which chart does this product use?". The list search reads chart names and
     conditions only, so a product title finds nothing there. */
  if (action === 'whichchart') {
    const term = typeof body.q === 'string' ? body.q.trim() : ''
    if (term.length < 3) return NextResponse.json({ products: [] })
    const base = adminBase()
    const d = await client.graphql<{ products: { nodes: { id: string; title: string; handle: string; featuredImage: { url: string } | null; metafield: { value: string } | null }[] } }>(
      `query($q: String!) { products(first: 8, query: $q) {
         nodes { id title handle featuredImage { url } metafield(namespace: "custom", key: "data_sizing_id_kiwi") { value } } } }`,
      { q: `title:*${term}* OR handle:*${term}*` })
    return NextResponse.json({ products: d.products.nodes.map(p => ({
      id: p.id, title: p.title, image: p.featuredImage?.url ?? null,
      chartId: (p.metafield?.value ?? '').trim() || null,
      adminUrl: base ? base + p.id.split('/').pop() : null, storeUrl: storeBase() + p.handle,
    })) })
  }

  /* assigned — the products actually carrying this chart id. Not the same question as `match`,
     which previews what the rules would select: a product keeps its chart until something
     reassigns it, so the two can legitimately disagree and the row count reflects this one. */
  if (action === 'assigned') {
    const base = adminBase()
    const rows = (await allProducts(client))
      .filter(p => (p.metafield?.value ?? '').trim() === id)
      .map(p => ({
        id: p.id,
        title: p.title,
        status: p.status,
        productType: p.productType || 'Uncategorised',
        image: p.featuredImage?.url ?? null,
        adminUrl: base ? base + p.id.split('/').pop() : null,
        storeUrl: storeBase() + p.handle,
      }))
    return NextResponse.json({ count: rows.length, products: rows.slice(0, 250) })
  }

  /* history — the timeline for one chart. Read only, needs no theme. */
  if (action === 'history') {
    const history = await readHistory(client)
    const entries = history[id] ?? []
    /* Entries written before thumbnails were stored have no image; look those up once here. */
    const missing = [...new Set(entries.flatMap(e => (e.products ?? []).filter(p => !p.image).map(p => p.id)))]
    if (missing.length) {
      const d = await client.graphql<{ nodes: ({ id: string; featuredImage: { url: string } | null } | null)[] }>(
        'query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id featuredImage { url } } } }', { ids: missing.slice(0, 250) })
      const img = new Map(d.nodes.filter(Boolean).map(n => [n!.id, n!.featuredImage?.url ?? null]))
      for (const e of entries) for (const p of e.products ?? []) if (!p.image && img.get(p.id)) p.image = img.get(p.id)
    }
    return NextResponse.json({ entries })
  }

  /* match — preview which products a rule set selects. No writes. */
  if (action === 'match') {
    if (!rules.length) return NextResponse.json({ count: 0, products: [], conflicts: [] })
    const matched = await matchProducts(client, rules, mode)
    const base = adminBase()
    return NextResponse.json({
      count: matched.length,
      products: matched.slice(0, 60).map(p => ({ ...p, adminUrl: base ? base + p.id.split('/').pop() : null, storeUrl: storeBase() + p.handle })),
      conflicts: await conflictsFor(client, id, matched),
      /* Every size the matched products actually sell, so the editor can offer the missing rows. */
      sizes: [...new Set(matched.flatMap(p => p.sizes))],
    })
  }

  /* forget — drop a deleted chart's history so it leaves the Deleted list for good. */
  if (action === 'forget') {
    const history = await readHistory(client)
    if (history[id]?.[0]?.action !== 'deleted') return NextResponse.json({ error: 'Only a deleted chart can be removed from the list' }, { status: 400 })
    delete history[id]; await writeHistory(client, history)
    return NextResponse.json({ ok: true, id })
  }

  const theme = await mainTheme(client)

  /* save — drafts only. Nothing on the storefront changes. */
  if (action === 'save') {
    const table = body.table as ChartTable | undefined
    if (!table) return NextResponse.json({ error: 'Missing table' }, { status: 400 })
    const errs = validateChart(id, table)
    if (errs.length) return NextResponse.json({ error: errs.join('; ') }, { status: 400 })
    const drafts = await readDrafts(client)
    drafts[id] = { ...table, ...(rules.length ? { rules, match: mode } : {}), updatedAt: new Date().toISOString() }
    await writeDrafts(client, drafts)
    void logChange(user.name, user.role, `Size chart ${id} saved as draft`, `${table.headers.join(', ')} · not live yet`)
    return NextResponse.json({ ok: true, id, draft: true })
  }

  /* publish — the draft becomes what shoppers see. */
  if (action === 'publish') {
    const drafts = await readDrafts(client)
    const table = (body.table as ChartTable | undefined) ?? drafts[id]
    if (!table) return NextResponse.json({ error: 'Nothing to publish for this chart' }, { status: 400 })
    const errs = validateChart(id, table)
    if (errs.length) return NextResponse.json({ error: errs.join('; ') }, { status: 400 })

    if (rules.length) {
      const clash = await conflictsFor(client, id, await matchProducts(client, rules, mode))
      if (clash.length) return NextResponse.json({ error: `${clash.length} matching product${clash.length === 1 ? ' is' : 's are'} already on another chart: ${clash.slice(0, 3).map(c => `${c.title} (${c.chartName})`).join(', ')}${clash.length > 3 ? '…' : ''}. A product can only have one chart — change the conditions first.`, conflicts: clash }, { status: 409 })
    }
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const previous = charts[id] ? { ...charts[id] } : null
    charts[id] = { ...table, ...(rules.length ? { rules, match: mode } : {}), updatedAt: new Date().toISOString() } as ChartTable

    const out = serialiseSeed(charts)
    if (Buffer.byteLength(out) > SEED_SIZE_LIMIT) {
      return NextResponse.json({ error: `Chart file would be ${Buffer.byteLength(out)} bytes, over the ${SEED_SIZE_LIMIT} limit` }, { status: 400 })
    }
    await writeThemeFile(client, theme.id, SEED_FILE, out, { actor: user.name })
    const stamped = await restampProducts(client, id, charts[id])

    /* Publish also runs the chart's own conditions, but only onto products that have no chart or
       already carry this one — never off another chart, which stays an explicit Apply. */
    let applied = 0, skipped = 0
    const chartRules = charts[id].rules ?? []
    if (chartRules.length) {
      const owner = new Map((await allProducts(client)).map(p => [p.id, (p.metafield?.value ?? '').trim()]))
      const matched = await matchProducts(client, chartRules, charts[id].match ?? 'any')
      const free = matched.filter(p => !owner.get(p.id))
      skipped = matched.filter(p => owner.get(p.id) && owner.get(p.id) !== id).length
      const value = JSON.stringify(charts[id])
      await setProductMetafields(client, free.flatMap(p => ([
        { ownerId: p.id, namespace: 'custom', key: 'data_sizing_id_kiwi', type: 'multi_line_text_field', value: id },
        { ownerId: p.id, namespace: 'custom', key: 'size_chart_json', type: 'json', value },
      ])))
      applied = free.length
      if (applied) await record(client, id, { by: user.name, action: 'applied', products: withAdmin(free), changes: [`Applied on publish to ${applied} product${applied === 1 ? '' : 's'}${skipped ? ` · ${skipped} left on their current chart` : ''}`] })
    }

    if (drafts[id]) { delete drafts[id]; await writeDrafts(client, drafts) }

    /* Only log a before/after when the table itself changed. A publish that just re-ran the rules is
       already covered by the Applied entry above; with nothing applied either, say so in one line. */
    const tableChanged = !previous || describe(previous, charts[id]).length > 0
    if (tableChanged) await record(client, id, { by: user.name, action: previous ? 'published' : 'created', before: previous ?? null, after: charts[id] })
    else if (!applied) await record(client, id, { by: user.name, action: 'published', changes: ['Republished — no table changes'] })
    void logChange(user.name, user.role, `Size chart ${id} published`,
      `${table.headers.join(', ')} · ${Object.keys(table.rows).join(', ')} · ${stamped} restamped · ${applied} newly applied · ${skipped} skipped`,
      { db: { before: previous ?? null, after: charts[id] } })
    return NextResponse.json({ ok: true, id, published: true, productsRestamped: stamped, applied, skipped })
  }

  /* apply — point the matching products at this chart. */
  if (action === 'apply') {
    if (!rules.length) return NextResponse.json({ error: 'Add at least one rule' }, { status: 400 })
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const table = charts[id]
    if (!table) return NextResponse.json({ error: `Publish chart ${id} before assigning products to it` }, { status: 400 })

    const matched = await matchProducts(client, rules, mode)
    const clash = await conflictsFor(client, id, matched)
    if (clash.length) return NextResponse.json({ error: `${clash.length} matching product${clash.length === 1 ? ' is' : 's are'} already on another chart. A product can only have one chart — change the conditions first.`, conflicts: clash }, { status: 409 })
    const tableValue = JSON.stringify(table)
    await setProductMetafields(client, matched.flatMap(p => ([
      { ownerId: p.id, namespace: 'custom', key: 'data_sizing_id_kiwi', type: 'multi_line_text_field', value: id },
      { ownerId: p.id, namespace: 'custom', key: 'size_chart_json', type: 'json', value: tableValue },
    ])))

    charts[id] = { ...table, rules, match: mode, updatedAt: new Date().toISOString() } as ChartTable
    await writeThemeFile(client, theme.id, SEED_FILE, serialiseSeed(charts), { actor: user.name })

    await record(client, id, { by: user.name, action: 'applied', products: withAdmin(matched),
      changes: [`Applied to ${matched.length} product${matched.length === 1 ? '' : 's'} · ${rules.map(r => `${r.kind}:${r.value}`).join(', ')}`] })
    void logChange(user.name, user.role, `Size chart ${id} applied to ${matched.length} products`,
      rules.map(r => `${r.kind}:${r.value}`).join(', '))
    return NextResponse.json({ ok: true, id, applied: matched.length })
  }

  /* drift — which products no longer match their published chart. Read only. */
  if (action === 'drift') {
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const rows = await findDrift(client, charts)
    return NextResponse.json({ count: rows.length, products: rows.slice(0, 100) })
  }

  /* resync — rewrite every drifted product's copy from the published chart. */
  if (action === 'resync') {
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const rows = (await findDrift(client, charts)).filter(r => charts[r.chartId])
    await setProductMetafields(client, rows.map(r => ({
      ownerId: r.id, namespace: 'custom', key: 'size_chart_json', type: 'json',
      value: JSON.stringify(charts[r.chartId]),
    })))
    void logChange(user.name, user.role, `Size charts re-synced`, `${rows.length} products repaired`)
    return NextResponse.json({ ok: true, repaired: rows.length })
  }

  /* reapply — re-run every chart's stored conditions. A product added today picks up its chart
     without anyone opening the editor. Safe to run on a schedule: it only writes where the
     product's chart id or copy is actually wrong. */
  if (action === 'reapply') {
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const current = new Map<string, { chartId: string; copy: string | null }>()
    let cursor: string | null = null
    for (;;) {
      const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: {
        id: string; chartId: { value: string } | null; copy: { value: string } | null }[] } } =
        await client.graphql(
          `query($a: String) {
             products(first: 250, after: $a, query: "status:ACTIVE") {
               pageInfo { hasNextPage endCursor }
               nodes {
                 id
                 chartId: metafield(namespace: "custom", key: "data_sizing_id_kiwi") { value }
                 copy: metafield(namespace: "custom", key: "size_chart_json") { value }
               }
             }
           }`, { a: cursor })
      for (const p of d.products.nodes) {
        current.set(p.id, { chartId: (p.chartId?.value ?? '').trim(), copy: p.copy?.value ?? null })
      }
      if (!d.products.pageInfo.hasNextPage) break
      cursor = d.products.pageInfo.endCursor
    }

    const writes: { ownerId: string; namespace: string; key: string; type: string; value: string }[] = []
    const touched: string[] = []
    const flagged: { id: string; title: string; chartId: string; reason: string }[] = []
    const flaggedIds = new Set<string>()
    for (const [chartId, chart] of Object.entries(charts)) {
      const rules = (chart as ChartTable).rules ?? []
      if (!rules.length) continue
      const wanted = JSON.stringify(chart)
      const matched = await matchProducts(client, rules, (chart as ChartTable).match ?? 'any')
      for (const p of matched) {
        const now = current.get(p.id)
        if (!now) continue
        /* Never steal a product from a chart someone assigned by hand or by another rule —
           but say so: a stale id from an old Kiwi chart can point at an unrelated chart (29 Oct 2026:
           men linen pants carried the "Women Linen Blend Waist Coat" id) and would otherwise stay wrong. */
        if (now.chartId && now.chartId !== chartId) {
          if (!flaggedIds.has(p.id)) {
            flaggedIds.add(p.id)
            const carried = charts[now.chartId] as ChartTable | undefined
            flagged.push({ id: p.id, title: p.title, chartId: now.chartId,
              reason: carried ? `matches "${(chart as ChartTable).name ?? chartId}" (${chartId}) but carries "${carried.name ?? now.chartId}" (${now.chartId})`
                              : `matches "${(chart as ChartTable).name ?? chartId}" (${chartId}) but carries ${now.chartId}, which is not in the chart file` })
          }
          continue
        }
        if (!now.chartId) {
          writes.push({ ownerId: p.id, namespace: 'custom', key: 'data_sizing_id_kiwi', type: 'multi_line_text_field', value: chartId })
        }
        if (now.copy !== wanted) {
          writes.push({ ownerId: p.id, namespace: 'custom', key: 'size_chart_json', type: 'json', value: wanted })
        }
        if (!now.chartId || now.copy !== wanted) touched.push(p.id)
      }
    }
    await setProductMetafields(client, writes)
    const n = new Set(touched).size
    if (n) void logChange(user.name, user.role, 'Size charts re-applied', `${n} products updated from stored conditions`, { runId: runIdFrom(req) })
    if (flagged.length) void logChange(user.name, user.role, 'Size charts: products on another chart',
      `${flagged.length} products match a chart's conditions but carry a different chart id — ${flagged.slice(0, 5).map(f => f.title).join(', ')}${flagged.length > 5 ? '…' : ''}`, { runId: runIdFrom(req) })
    return NextResponse.json({ ok: true, productsUpdated: n, writes: writes.length, flaggedCount: flagged.length, flagged: withAdmin(flagged).slice(0, 100) })
  }

  /* duplicate — a copy under a fresh id, left as a draft so it cannot go live by accident. */
  if (action === 'duplicate') {
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const drafts = await readDrafts(client)
    const src = charts[id] ?? drafts[id]
    if (!src) return NextResponse.json({ error: `Chart ${id} does not exist` }, { status: 404 })
    const copyId = String(Date.now()).slice(-9)
    drafts[copyId] = { ...src, name: `${src.name ?? 'Chart'} (copy)`, updatedAt: new Date().toISOString() }
    await writeDrafts(client, drafts)
    void logChange(user.name, user.role, `Size chart ${id} duplicated`, `new draft ${copyId}`)
    return NextResponse.json({ ok: true, id: copyId, duplicated: true })
  }

  /* unpublish — off the site, kept as a draft. Products keep their copy until reassigned. */
  if (action === 'unpublish') {
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const live = charts[id]
    if (!live) return NextResponse.json({ error: `Chart ${id} is not live` }, { status: 404 })
    const drafts = await readDrafts(client)
    drafts[id] = { ...live, updatedAt: new Date().toISOString() }
    delete charts[id]
    await writeThemeFile(client, theme.id, SEED_FILE, serialiseSeed(charts), { actor: user.name })
    await writeDrafts(client, drafts)
    await record(client, id, { by: user.name, action: 'unpublished', changes: ['Taken off the site, kept as a draft'] })
    void logChange(user.name, user.role, `Size chart ${id} unpublished`, 'kept as a draft')
    return NextResponse.json({ ok: true, id, unpublished: true })
  }

  /* delete — out of the live file and out of drafts. */
  if (action === 'delete') {
    let charts: ChartMap
    try { charts = await readSeed(client, theme.id) } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
    }
    const drafts = await readDrafts(client)
    if (!charts[id] && !drafts[id]) return NextResponse.json({ error: `Chart ${id} does not exist` }, { status: 404 })
    delete charts[id]
    if (drafts[id]) { delete drafts[id]; await writeDrafts(client, drafts) }
    await writeThemeFile(client, theme.id, SEED_FILE, serialiseSeed(charts), { actor: user.name })
    const cleared = await unstampProducts(client, id)
    await record(client, id, { by: user.name, action: 'deleted', products: withAdmin(cleared),
      changes: [`Chart deleted · cleared from ${cleared.length} product${cleared.length === 1 ? '' : 's'}`] })
    void logChange(user.name, user.role, `Size chart ${id} deleted`, `${Object.keys(charts).length} charts left · cleared from ${cleared.length} products`)
    return NextResponse.json({ ok: true, id, deleted: true, cleared: cleared.length })
  }

  return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 })
}
