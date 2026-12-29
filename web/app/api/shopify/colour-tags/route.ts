import { NextResponse } from 'next/server'
import { getStaffUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { missingReportTags, type StoreProduct } from '@/lib/ad-links'
import { runIdFrom } from '@/lib/nightly-tasks'
import { clientFromEnv, retryShopify5xx } from '@/lib/shopify-client'

export const runtime = 'nodejs'
export const maxDuration = 120

/** Colour report tags: every active product of Non Flash Sale with a Women or Men tag carries the last part of its ad link
 *  as a tag, so Shopify's landing page report lists each colour on its own line (lib/ad-links).
 *
 *  POST { action: 'preview' }   list the products still missing the tag, write nothing
 *  POST { action: 'add' }       add it (the nightly job's action). Tags are only added, never removed. */
export async function POST(req: Request) {
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getStaffUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const user = sessionUser ?? { name: 'Nightly job', role: 'system' }
  const runId = runIdFrom(req)
  const body = (await req.json().catch(() => ({}))) as { action?: unknown }
  const action = body.action === 'preview' ? 'preview' : 'add'

  try {
    const client = clientFromEnv()
    type Node = { id: string; title: string; handle: string; status: string; productType: string; tags: string[] }
    type Page = { collectionByHandle: { products: { pageInfo: { hasNextPage: boolean; endCursor: string }; nodes: Node[] } } | null }
    const products: StoreProduct[] = []
    let after: string | null = null
    for (;;) {
      const d: Page = await client.graphql<Page>(
        `query($after: String) { collectionByHandle(handle: "non-flash-sale") { products(first: 250, after: $after) { pageInfo { hasNextPage endCursor } nodes { id title handle status productType tags } } } }`,
        { after },
      )
      const page = d.collectionByHandle?.products
      if (!page) throw new Error('The Non Flash Sale collection was not found.')
      products.push(...page.nodes.filter(n => n.status === 'ACTIVE').map(n => ({ ...n, image: null, price: 0, stock: 0, sizes: [] })))
      if (!page.pageInfo.hasNextPage) break
      after = page.pageInfo.endCursor
    }

    const missing = missingReportTags(products)
    const errors: string[] = []
    let added = 0
    if (action === 'add') {
      for (const m of missing) {
        const r = await retryShopify5xx(() => client.graphql<{ tagsAdd: { userErrors: { message: string }[] } }>(
          `mutation($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { userErrors { message } } }`,
          { id: m.id, tags: [m.tag] },
        ))
        if (r.tagsAdd.userErrors.length) errors.push(`${m.handle}: ${r.tagsAdd.userErrors.map(e => e.message).join('; ')}`)
        else added++
      }
      if (added) await logChange(user.name, user.role, 'Colour report tags added', `${added} product(s): ${missing.slice(0, 20).map(m => m.tag).join(', ')}`, { runId })
    }
    return NextResponse.json({ ok: errors.length === 0, action, checked: products.length, missing: missing.length, added, sample: missing.slice(0, 20), errors: errors.slice(0, 20) }, { status: errors.length ? 500 : 200 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
