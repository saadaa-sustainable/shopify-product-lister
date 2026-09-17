import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { readUploadHistory, saveUploadRun, updateUploadRun, type UploadRun } from '@/lib/upload-history'
import { notifyUpload } from '@/lib/launch-notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export interface LiveUploadProduct {
  id: string; title: string; handle: string; status: string; image: string | null; adminUrl: string | null
}

function adminBase(): string {
  const store = (process.env.SHOPIFY_STORE ?? '').replace(/^https?:\/\//, '').replace(/\.myshopify\.com.*$/, '')
  return store ? `https://admin.shopify.com/store/${store}/products/` : ''
}

/** History plus the current state of the products each run created. */
export async function GET() {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const client = clientFromEnv()
  const { history } = await readUploadHistory(client)

  const ids = Array.from(new Set(history.slice(0, 10).flatMap(r => r.products.filter(p => p.id).map(p => p.id))))
  const base = adminBase()
  const products: Record<string, LiveUploadProduct> = {}
  for (let i = 0; i < ids.length; i += 100) {
    try {
      const d = await client.graphql<{ nodes: ({ id: string; title: string; handle: string; status: string; featuredImage: { url: string } | null } | null)[] }>(
        `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title handle status featuredImage { url(transform: { maxWidth: 160 }) } } } }`,
        { ids: ids.slice(i, i + 100) })
      for (const n of d.nodes) {
        if (n?.id) products[n.id] = { id: n.id, title: n.title, handle: n.handle, status: n.status, image: n.featuredImage?.url ?? null, adminUrl: base ? base + n.id.split('/').pop() : null }
      }
    } catch { /* a missing product is shown as deleted */ }
  }
  return NextResponse.json({ history, products, storeBase: `https://${process.env.SHOPIFY_STOREFRONT_DOMAIN || 'saadaa.in'}/products/` })
}

/**
 * `record` stores the run the browser just finished (the batch is orchestrated client-side,
 * so only it knows the whole picture). `activate` publishes a run's drafts; `undo` deletes
 * them, refusing anything that is no longer an empty draft.
 */
export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json() as { action?: string; runId?: string; run?: UploadRun }
  const client = clientFromEnv()

  if (body.action === 'record') {
    const run = body.run
    if (!run?.id) return NextResponse.json({ error: 'No run supplied' }, { status: 400 })
    const { history } = await readUploadHistory(client)
    const first = !history.some(r => r.id === run.id)
    await saveUploadRun(client, { ...run, user: user.name || user.email, ts: run.ts || new Date().toISOString() })
    // Announce once per batch — the family step rewrites the same entry later.
    if (first) {
      void notifyUpload({
        user: user.name || user.email,
        filename: run.filename,
        created: run.created,
        partial: run.partial,
        failed: run.failed,
        products: run.products.map(p => ({ title: p.title, status: p.status })),
        families: run.families.map(f => f.code),
      })
    }
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'pin') {
    const { runId } = body
    if (!runId) return NextResponse.json({ error: 'No run supplied' }, { status: 400 })
    const { history } = await readUploadHistory(client)
    const run = history.find(r => r.id === runId)
    if (!run) return NextResponse.json({ error: 'Run not found' }, { status: 404 })
    const updated = await updateUploadRun(client, runId, { pinned: !run.pinned })
    return NextResponse.json({ ok: true, run: updated })
  }

  const { action, runId } = body
  if (!runId || (action !== 'undo' && action !== 'activate')) return NextResponse.json({ error: 'Unknown action' }, { status: 400 })

  const { history } = await readUploadHistory(client)
  const run = history.find(r => r.id === runId)
  if (!run) return NextResponse.json({ error: 'Run not found' }, { status: 404 })
  const made = run.products.filter(p => p.id)
  if (!made.length) return NextResponse.json({ error: 'That run created nothing' }, { status: 400 })

  type Live = { id: string; title: string; status: string; totalInventory: number }
  const live: Record<string, Live> = {}
  for (let i = 0; i < made.length; i += 50) {
    const d = await client.graphql<{ nodes: (Live | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title status totalInventory } } }`,
      { ids: made.slice(i, i + 50).map(p => p.id) })
    for (const n of d.nodes) if (n?.id) live[n.id] = n
  }

  const errors: string[] = []
  const done: string[] = []

  if (action === 'activate') {
    for (const p of made) {
      const l = live[p.id]
      if (!l) { errors.push(`${p.title}: no longer exists`); continue }
      if (l.status === 'ACTIVE') { done.push(p.id); continue }
      const r = await client.graphql<{ productUpdate: { userErrors: { message: string }[] } }>(
        `mutation($p: ProductInput!) { productUpdate(input: $p) { userErrors { message } } }`,
        { p: { id: p.id, status: 'ACTIVE' } })
      if (r.productUpdate.userErrors.length) errors.push(`${p.title}: ${r.productUpdate.userErrors.map(e => e.message).join(', ')}`)
      else done.push(p.id)
    }
    const updated = await updateUploadRun(client, runId, { activatedAt: new Date().toISOString(), activatedBy: user.name || user.email })
    logChange(user.name || user.email, user.role, 'Upload Batch Activated', `${done.length} product(s) set ACTIVE from upload history`)
    return NextResponse.json({ ok: true, done: done.length, errors, run: updated })
  }

  const unsafe = made.filter(p => { const l = live[p.id]; return l && (l.status !== 'DRAFT' || (l.totalInventory ?? 0) > 0) })
  if (unsafe.length) {
    return NextResponse.json({
      error: `Refused: ${unsafe.length} product(s) are no longer empty drafts (${unsafe.slice(0, 3).map(p => p.title).join(', ')}). Delete those in Shopify if you really mean to.`,
    }, { status: 409 })
  }

  for (const p of made) {
    if (!live[p.id]) { done.push(p.id); continue }
    const r = await client.graphql<{ productDelete: { userErrors: { message: string }[] } }>(
      `mutation($id: ID!) { productDelete(input: { id: $id }) { deletedProductId userErrors { message } } }`, { id: p.id })
    if (r.productDelete.userErrors.length) errors.push(`${p.title}: ${r.productDelete.userErrors.map(e => e.message).join(', ')}`)
    else done.push(p.id)
  }

  const updated = await updateUploadRun(client, runId, { undoneAt: new Date().toISOString(), undoneBy: user.name || user.email })
  logChange(user.name || user.email, user.role, 'Upload Batch Undone', `${done.length} product(s) deleted from upload history`)
  return NextResponse.json({ ok: true, done: done.length, errors, run: updated })
}
