import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { readLaunchHistory, updateLaunchRun, adminProductBase } from '@/lib/color-launch-history'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Current state of the products a run created — status/image live in Shopify, not the log. */
export interface LiveProduct { id: string; status: string; image: string | null; handle: string; title: string; adminUrl: string | null }

export async function GET() {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const client = clientFromEnv()
  const { history } = await readLaunchHistory(client)

  const ids = Array.from(new Set(history.slice(0, 20).flatMap(r => r.created.map(c => c.id))))
  const base = adminProductBase()
  const products: Record<string, LiveProduct> = {}
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    try {
      const d = await client.graphql<{ nodes: ({ id: string; title: string; handle: string; status: string; featuredImage: { url: string } | null } | null)[] }>(
        `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title handle status featuredImage { url(transform: { maxWidth: 160 }) } } } }`, { ids: chunk })
      for (const n of d.nodes) {
        if (n?.id) products[n.id] = { id: n.id, title: n.title, handle: n.handle, status: n.status, image: n.featuredImage?.url ?? null, adminUrl: base ? base + n.id.split('/').pop() : null }
      }
    } catch { /* missing = deleted; the UI shows that */ }
  }
  return NextResponse.json({ history, products, storeBase: `https://${process.env.SHOPIFY_STOREFRONT_DOMAIN || 'saadaa.in'}/products/` })
}

/**
 * Two follow-ups on a finished run.
 *
 * `undo` deletes the drafts the run created and rewrites the family list without them. It
 * refuses anything that is no longer a zero-sales DRAFT, so a product that has gone live or
 * taken an order is never destroyed by a stale history row.
 *
 * `activate` publishes those drafts and drops the PAUSE tag the launch adds.
 */
export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { action, runId } = await req.json() as { action?: string; runId?: string }
  if (!runId || (action !== 'undo' && action !== 'activate')) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })

  const client = clientFromEnv()
  const { history } = await readLaunchHistory(client)
  const run = history.find(r => r.id === runId)
  if (!run) return NextResponse.json({ error: 'Run not found' }, { status: 404 })

  const ids = run.created.map(c => c.id)
  if (!ids.length) return NextResponse.json({ error: 'That run created nothing' }, { status: 400 })

  type Live = { id: string; title: string; status: string; totalInventory: number }
  const live: Record<string, Live> = {}
  for (let i = 0; i < ids.length; i += 50) {
    const d = await client.graphql<{ nodes: (Live | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title status totalInventory } } }`, { ids: ids.slice(i, i + 50) })
    for (const n of d.nodes) if (n?.id) live[n.id] = n
  }

  const errors: string[] = []
  const done: string[] = []

  if (action === 'activate') {
    for (const c of run.created) {
      const p = live[c.id]
      if (!p) { errors.push(`${c.title}: no longer exists`); continue }
      if (p.status === 'ACTIVE') { done.push(c.id); continue }
      const cur = await client.graphql<{ product: { tags: string[] } | null }>(`query($id: ID!) { product(id: $id) { tags } }`, { id: c.id })
      const tags = (cur.product?.tags ?? []).filter(t => t !== 'PAUSE')
      const r = await client.graphql<{ productUpdate: { userErrors: { message: string }[] } }>(
        `mutation($p: ProductInput!) { productUpdate(input: $p) { userErrors { message } } }`,
        { p: { id: c.id, status: 'ACTIVE', tags } })
      if (r.productUpdate.userErrors.length) errors.push(`${c.title}: ${r.productUpdate.userErrors.map(e => e.message).join(', ')}`)
      else done.push(c.id)
    }
    const updated = await updateLaunchRun(client, runId, { activatedAt: new Date().toISOString(), activatedBy: user.name || user.email })
    logChange(user.name || user.email, user.role, 'New Color Launch Activated', `${done.length} product(s) set ACTIVE, PAUSE tag removed`)
    return NextResponse.json({ ok: true, done: done.length, errors, run: updated })
  }

  // undo — destructive, so every product is checked first and the whole run is refused on doubt.
  const unsafe = run.created.filter(c => {
    const p = live[c.id]
    return p && (p.status !== 'DRAFT' || (p.totalInventory ?? 0) > 0)
  })
  if (unsafe.length) {
    return NextResponse.json({
      error: `Refused: ${unsafe.length} product(s) are no longer empty drafts (${unsafe.slice(0, 3).map(c => c.title).join(', ')}). Delete those in Shopify if you really mean to.`,
    }, { status: 409 })
  }

  for (const c of run.created) {
    if (!live[c.id]) { done.push(c.id); continue } // already gone
    const r = await client.graphql<{ productDelete: { userErrors: { message: string }[] } }>(
      `mutation($id: ID!) { productDelete(input: { id: $id }) { deletedProductId userErrors { message } } }`, { id: c.id })
    if (r.productDelete.userErrors.length) errors.push(`${c.title}: ${r.productDelete.userErrors.map(e => e.message).join(', ')}`)
    else done.push(c.id)
  }

  // Rewrite the family list without the deleted ids.
  const deleted = new Set(done)
  const remaining = run.familyUpdated.map(f => f.id).filter(id => !deleted.has(id))
  if (remaining.length) {
    for (let i = 0; i < remaining.length; i += 25) {
      const chunk = remaining.slice(i, i + 25)
      await client.graphql(
        `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
        { m: chunk.map(id => ({ ownerId: id, namespace: 'custom', key: 'product_variants', type: 'list.product_reference', value: JSON.stringify(remaining) })) })
    }
  }

  const updated = await updateLaunchRun(client, runId, { undoneAt: new Date().toISOString(), undoneBy: user.name || user.email })
  logChange(user.name || user.email, user.role, 'New Color Launch Undone', `${done.length} draft(s) deleted, family list rewritten to ${remaining.length} product(s)`)
  return NextResponse.json({ ok: true, done: done.length, errors, run: updated })
}
