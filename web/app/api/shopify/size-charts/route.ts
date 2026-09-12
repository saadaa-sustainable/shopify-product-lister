import { NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import {
  SEED_FILE, SEED_SIZE_LIMIT,
  parseSeed, serialiseSeed, validateChart, type ChartMap, type ChartTable,
} from '@/lib/size-charts'

export const runtime = 'nodejs'

export interface ChartRow {
  id: string
  name: string | null
  note: string | null
  headers: string[]
  sizes: string[]
  table: ChartTable
  /** ACTIVE products whose metafield points at this chart. */
  products: number
}

interface ProductNode { id: string; title: string; metafield: { value: string } | null }

/** Every ACTIVE product with its chart id, so the UI can show usage and find the orphans. */
async function productUsage(client: ShopifyClient): Promise<{ byChart: Map<string, number>; unassigned: number; total: number }> {
  const byChart = new Map<string, number>()
  let unassigned = 0, total = 0, cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: ProductNode[] } } =
      await client.graphql(
        `query($a: String) {
           products(first: 250, after: $a, query: "status:ACTIVE") {
             pageInfo { hasNextPage endCursor }
             nodes { id title metafield(namespace: "custom", key: "data_sizing_id_kiwi") { value } }
           }
         }`, { a: cursor })
    for (const p of d.products.nodes) {
      total++
      const v = (p.metafield?.value ?? '').trim()
      if (!v) { unassigned++; continue }
      byChart.set(v, (byChart.get(v) ?? 0) + 1)
    }
    if (!d.products.pageInfo.hasNextPage) break
    cursor = d.products.pageInfo.endCursor
  }
  return { byChart, unassigned, total }
}

/** Products are joined to a chart by `data_sizing_id_kiwi`; each also carries the table itself in
 *  `size_chart_json` so the PDP can render it without a fetch. Rewrite that copy after an edit. */
async function restampProducts(client: ShopifyClient, chartId: string, table: ChartTable): Promise<number> {
  const ids: string[] = []
  let cursor: string | null = null
  for (;;) {
    const d: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: ProductNode[] } } =
      await client.graphql(
        `query($a: String) {
           products(first: 250, after: $a, query: "status:ACTIVE") {
             pageInfo { hasNextPage endCursor }
             nodes { id title metafield(namespace: "custom", key: "data_sizing_id_kiwi") { value } }
           }
         }`, { a: cursor })
    for (const p of d.products.nodes) {
      if ((p.metafield?.value ?? '').trim() === chartId) ids.push(p.id)
    }
    if (!d.products.pageInfo.hasNextPage) break
    cursor = d.products.pageInfo.endCursor
  }
  const value = JSON.stringify(table)
  for (let i = 0; i < ids.length; i += 25) {
    const metafields = ids.slice(i, i + 25).map(ownerId => ({
      ownerId, namespace: 'custom', key: 'size_chart_json', type: 'json', value,
    }))
    const d: { metafieldsSet: { userErrors: { field: string[]; message: string }[] } } =
      await client.graphql(
        `mutation($m: [MetafieldsSetInput!]!) {
           metafieldsSet(metafields: $m) { metafields { id } userErrors { field message } }
         }`, { m: metafields })
    const errs = d.metafieldsSet.userErrors
    if (errs.length) throw new Error(errs.map(e => e.message).join('; '))
  }
  return ids.length
}

async function readSeed(client: ShopifyClient, themeId: string): Promise<ChartMap> {
  const bodies = await readThemeFiles(client, themeId, [SEED_FILE])
  const raw = bodies.get(SEED_FILE)
  if (!raw) throw new Error(`${SEED_FILE} not found on the published theme`)
  return parseSeed(raw)
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const client = clientFromEnv()
  let theme
  try {
    theme = await mainTheme(client)
  } catch {
    return NextResponse.json({ error: 'No published theme found' }, { status: 502 })
  }

  let charts: ChartMap
  try {
    charts = await readSeed(client, theme.id)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
  }

  const usage = await productUsage(client)
  const rows: ChartRow[] = Object.entries(charts).map(([id, table]) => ({
    id,
    name: table.name ?? null,
    note: table.note ?? null,
    headers: table.headers,
    sizes: Object.keys(table.rows),
    table,
    products: usage.byChart.get(id) ?? 0,
  })).sort((a, b) => b.products - a.products || a.id.localeCompare(b.id))

  /** Chart ids products point at that the file has no entry for — those PDPs fall back to Kiwi. */
  const dangling = [...usage.byChart.keys()].filter(id => !(id in charts))
    .map(id => ({ id, products: usage.byChart.get(id) ?? 0 }))

  return NextResponse.json({
    theme: theme.name,
    checkedAt: new Date().toISOString(),
    charts: rows,
    dangling,
    productsTotal: usage.total,
    productsUnassigned: usage.unassigned,
  })
}

/** Save one chart back into the theme's chart file. */
export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await req.json()) as { id?: unknown; table?: unknown; remove?: unknown }
  const id = typeof body.id === 'string' ? body.id.trim() : ''
  if (!id) return NextResponse.json({ error: 'Missing chart id' }, { status: 400 })

  const client = clientFromEnv()
  const theme = await mainTheme(client)
  let charts: ChartMap
  try {
    charts = await readSeed(client, theme.id)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the chart file' }, { status: 502 })
  }

  const before = charts[id]
  if (body.remove === true) {
    if (!before) return NextResponse.json({ error: `Chart ${id} is not in the file` }, { status: 404 })
    delete charts[id]
  } else {
    const table = body.table as ChartTable | undefined
    if (!table || !Array.isArray(table.headers) || !table.rows) {
      return NextResponse.json({ error: 'Missing table' }, { status: 400 })
    }
    const errs = validateChart(id, table)
    if (errs.length) return NextResponse.json({ error: errs.join('; ') }, { status: 400 })
    charts[id] = table
  }

  const out = serialiseSeed(charts)
  if (Buffer.byteLength(out) > SEED_SIZE_LIMIT) {
    return NextResponse.json({ error: `Chart file would be ${Buffer.byteLength(out)} bytes, over the ${SEED_SIZE_LIMIT} limit` }, { status: 400 })
  }
  await writeThemeFile(client, theme.id, SEED_FILE, out)

  /* Every product using this chart carries its own copy in custom.size_chart_json — that is what the
     PDP renders from, so it has to move with the file or the two drift apart. */
  const stamped = body.remove === true ? 0 : await restampProducts(client, id, charts[id])

  const action = body.remove === true ? `Size chart ${id} deleted` : `Size chart ${id} ${before ? 'updated' : 'created'}`
  const detail = body.remove === true
    ? `${Object.keys(charts).length} charts left in ${SEED_FILE}`
    : `${(body.table as ChartTable).headers.join(', ')} · ${Object.keys((body.table as ChartTable).rows).join(', ')} · ${stamped} products restamped`
  await logChange(user.name, user.role, action, detail)

  return NextResponse.json({ ok: true, id, bytes: Buffer.byteLength(out), charts: Object.keys(charts).length, productsRestamped: stamped })
}
