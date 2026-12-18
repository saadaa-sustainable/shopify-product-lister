import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { runIdFrom } from '@/lib/nightly-tasks'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'
export const maxDuration = 60

// The window starts before the store's first order. Shopify Analytics accounts for returns.
const LIFETIME_SALES = 'FROM sales SHOW quantity_ordered, net_items_sold SINCE 2019-01-01 UNTIL today'

type SalesResult = {
  shop: {
    id: string
    metafield: { value: string; compareDigest: string } | null
  }
  shopifyqlQuery: {
    parseErrors: string[]
    tableData: { rows: { net_items_sold: string; quantity_ordered: string }[] } | null
  } | null
}

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET
  const isCron = !!secret && req.headers.get('x-cron-key') === secret
  const user = isCron ? { name: 'Nightly job', role: 'system' } : await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isCron && user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => null) as { action?: unknown } | null
  const action = body?.action
  if (action !== 'preview' && action !== 'publish') {
    return NextResponse.json({ error: 'Expected action preview or publish' }, { status: 400 })
  }

  if (action === 'publish' && !isCron) {
    return NextResponse.json({ error: 'Cron authorization required to publish' }, { status: 403 })
  }

  try {
    const client = clientFromEnv()
    const data = await client.graphql<SalesResult>(
      `query LifetimeNetItemsSold($sql: String!) {
        shop { id metafield(namespace: "custom", key: "units_sold") { value compareDigest } }
        shopifyqlQuery(query: $sql) { parseErrors tableData { rows } }
      }`,
      { sql: LIFETIME_SALES },
    )
    const analytics = data.shopifyqlQuery
    const rows = analytics?.tableData?.rows
    if (analytics?.parseErrors.length || rows?.length !== 1) {
      throw new Error(analytics?.parseErrors.join('; ') || 'Expected one lifetime Shopify Analytics row')
    }
    const count = Number(rows[0].net_items_sold)
    const gross = Number(rows[0].quantity_ordered)
    if (!Number.isSafeInteger(count) || !Number.isSafeInteger(gross) || count <= 0 || count > gross) {
      throw new Error('Invalid lifetime Shopify Analytics quantities')
    }

    const stored = data.shop.metafield
    const before = stored ? Number(stored.value) : null
    const changed = count !== before
    if (action === 'publish' && changed) {
      const result = await client.graphql<{
        metafieldsSet: {
          metafields: { value: string }[] | null
          userErrors: { message: string }[]
        }
      }>(
        `mutation PublishLifetimeNetItemsSold($values: [MetafieldsSetInput!]!) {
          metafieldsSet(metafields: $values) { metafields { value } userErrors { message } }
        }`,
        { values: [{
          ownerId: data.shop.id,
          namespace: 'custom',
          key: 'units_sold',
          type: 'number_integer',
          value: String(count),
          compareDigest: stored?.compareDigest ?? null,
        }] },
      )
      const { metafields, userErrors } = result.metafieldsSet
      if (userErrors.length) throw new Error(userErrors.map(error => error.message).join('; '))
      if (metafields?.[0]?.value !== String(count)) throw new Error('Shopify did not return the expected saved count')
      await logChange(user.name, user.role, 'Pieces sold count updated', `shop custom.units_sold ${before ?? '—'} → ${count}`, { runId: runIdFrom(req) })
    }

    return NextResponse.json({ ok: true, action, before, count, changed })
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 })
  }
}
