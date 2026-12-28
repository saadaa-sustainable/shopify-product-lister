import { governedStaging } from '@/lib/shopify-change-boundary'
import { NextResponse } from 'next/server'
import { clientFromEnv, retryShopify5xx } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { runIdFrom } from '@/lib/nightly-tasks'
import { BRAND_VENDOR } from '@/lib/brand'

export const runtime = 'nodejs'
export const maxDuration = 120

/** Vendor check: every product's vendor must be exactly BRAND_VENDOR ('Saadaa').
 *
 *  POST { action: 'preview' }   list the products whose vendor is anything else, write nothing
 *  POST { action: 'fix' }       set those products' vendor to 'Saadaa' (the nightly job's action)
 *  Shopify's vendor search is not exact (it matches 'सादा / SAADAA' too), so every product is
 *  read and compared here. */
export async function POST(req: Request) {
  const cronKey = req.headers.get('x-cron-key')
  const isCron = !!process.env.CRON_SECRET && cronKey === process.env.CRON_SECRET
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const user = sessionUser ?? { name: 'Nightly job', role: 'system' }
  const runId = runIdFrom(req)
  const body = (await req.json().catch(() => ({}))) as { action?: unknown }
  const action = body.action === 'preview' ? 'preview' : 'fix'

  // Existing nightly bulk writes are intentionally not authorized by the single-operation pilot.
  if (governedStaging() && action !== 'preview') return NextResponse.json({ error: 'Use a registered, approved single-product vendor operation in staging.' }, { status: 409 })

  try {
    const client = clientFromEnv()
    type Page = { products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { id: string; title: string; vendor: string }[] } }
    const wrong: { id: string; title: string; vendor: string }[] = []
    let after: string | null = null
    for (;;) {
      const d: Page = await client.graphql<Page>(
        `query($after: String) { products(first: 250, after: $after) { pageInfo { hasNextPage endCursor } nodes { id title vendor } } }`,
        { after },
      )
      wrong.push(...d.products.nodes.filter(p => p.vendor !== BRAND_VENDOR))
      if (!d.products.pageInfo.hasNextPage) break
      after = d.products.pageInfo.endCursor
    }
    const errors: string[] = []
    let fixed = 0
    if (action === 'fix') {
      for (const p of wrong) {
        const r = await retryShopify5xx(() => client.graphql<{ productUpdate: { userErrors: { message: string }[] } }>(
          `mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }`,
          { p: { id: p.id, vendor: BRAND_VENDOR } },
        ))
        if (r.productUpdate.userErrors.length) errors.push(`${p.title}: ${r.productUpdate.userErrors.map(e => e.message).join('; ')}`)
        else fixed++
      }
      if (fixed) await logChange(user.name, user.role, 'Product vendor set to Saadaa', `${fixed} product(s): ${wrong.slice(0, 20).map(p => `${p.title} (${p.vendor || 'blank'})`).join(', ')}`, { runId })
    }
    return NextResponse.json({ ok: errors.length === 0, action, wrong: wrong.length, fixed, sample: wrong.slice(0, 20), errors: errors.slice(0, 20) }, { status: errors.length ? 500 : 200 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
