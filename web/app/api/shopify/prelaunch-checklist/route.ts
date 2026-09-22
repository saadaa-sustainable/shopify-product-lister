import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { appendHistory, activeTags, type HistoryEntry } from '@/lib/prelaunch-history'
import { styleTagOf } from '@/lib/prelaunch'

export const runtime = 'nodejs'

/**
 * End-of-pre-launch checklist.
 *
 * Two things go live for a pre-launch and both have to be undone when it ends:
 *   1. the display price (custom.prelaunch_price / _compare_at metafields)
 *   2. the PDP template (templateSuffix "pre-launch" — countdown, notify-me, no ATC)
 *
 * Neither is searchable: Shopify's product query silently IGNORES `template_suffix:` and
 * `metafields.custom.*:` (verified 29 Aug — both return the whole catalogue), so this reads
 * the full catalogue once and filters here. ~1,240 products = 5 pages, ~6s, 68 cost points each.
 */
const NAMESPACE = 'custom'
const KEY_PRICE = 'prelaunch_price'
const KEY_COMPARE = 'prelaunch_compare_at'
const TEMPLATE = 'pre-launch'
const PAGE = 250
const BATCH = 25 // metafieldsSet / metafieldsDelete cap

export interface ChecklistProduct {
  id: string
  title: string
  handle: string
  status: string
  image: string | null
  totalInventory: number
  templateSuffix: string
  styleTag: string | null
  price: string | null
  compareAt: string | null
  prelaunchPrice: string | null
  prelaunchCompare: string | null
}

const SCAN = `
  query($cursor: String) {
    products(first: ${PAGE}, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id title handle status templateSuffix tags totalInventory
        featuredImage { url(transform: { maxWidth: 320, maxHeight: 427 }) }
        priceRangeV2 { minVariantPrice { amount } }
        compareAtPriceRange { maxVariantCompareAtPrice { amount } }
        pl: metafield(namespace: "${NAMESPACE}", key: "${KEY_PRICE}") { value }
        pc: metafield(namespace: "${NAMESPACE}", key: "${KEY_COMPARE}") { value }
      }
    }
  }`

type ScanNode = {
  id: string; title: string; handle: string; status: string; templateSuffix: string | null
  tags: string[]; totalInventory: number
  featuredImage: { url: string } | null
  priceRangeV2: { minVariantPrice: { amount: string } } | null
  compareAtPriceRange: { maxVariantCompareAtPrice: { amount: string } } | null
  pl: { value: string } | null
  pc: { value: string } | null
}
type ScanPage = { products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: ScanNode[] } }

/** Every product that is either priced for pre-launch or sitting on the pre-launch template. */
async function scan(client: ShopifyClient): Promise<{ products: ChecklistProduct[]; scanned: number }> {
  const out: ChecklistProduct[] = []
  let cursor: string | null = null
  let scanned = 0
  do {
    const data: ScanPage = await client.graphql<ScanPage>(SCAN, { cursor })
    for (const n of data.products.nodes) {
      scanned++
      const suffix = n.templateSuffix ?? ''
      const priced = n.pl != null
      // Archived products are out of the launch loop — keep them from burying the real list.
      if ((!priced && suffix !== TEMPLATE) || n.status === 'ARCHIVED') continue
      out.push({
        id: n.id,
        title: n.title,
        handle: n.handle,
        status: n.status,
        image: n.featuredImage?.url ?? null,
        totalInventory: n.totalInventory ?? 0,
        templateSuffix: suffix,
        styleTag: styleTagOf(n.tags),
        price: n.priceRangeV2?.minVariantPrice?.amount ?? null,
        compareAt: n.compareAtPriceRange?.maxVariantCompareAtPrice?.amount ?? null,
        prelaunchPrice: n.pl?.value ?? null,
        prelaunchCompare: n.pc?.value ?? null,
      })
    }
    cursor = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null
  } while (cursor)
  return { products: out, scanned }
}

// GET — the whole checklist: priced products, pre-launch-template products, scan meta.
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { products, scanned } = await scan(clientFromEnv())
    const priced = products.filter(p => p.prelaunchPrice != null)
    const templated = products.filter(p => p.templateSuffix === TEMPLATE)
    return NextResponse.json({
      products,
      scanned,
      counts: {
        priced: priced.length,
        templated: templated.length,
        // The two lists drift when only half a launch was undone — that is the whole point of this tab.
        pricedNotTemplated: priced.filter(p => p.templateSuffix !== TEMPLATE).length,
        templatedNotPriced: templated.filter(p => p.prelaunchPrice == null).length,
      },
    })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Checklist failed' }, { status: 500 })
  }
}

interface Body {
  action: 'restore-price' | 'default-template' | 'end-prelaunch'
  ids: string[]
  /** Only for the audit line + history entry — the group these ids came from. */
  tag?: string
}

async function restorePrice(client: ShopifyClient, ids: string[]): Promise<string[]> {
  const errors: string[] = []
  const identifiers = ids.flatMap(id => [
    { ownerId: id, namespace: NAMESPACE, key: KEY_PRICE },
    { ownerId: id, namespace: NAMESPACE, key: KEY_COMPARE },
  ])
  const MUT = `
    mutation($metafields: [MetafieldIdentifierInput!]!) {
      metafieldsDelete(metafields: $metafields) { userErrors { field message } }
    }`
  for (let i = 0; i < identifiers.length; i += BATCH) {
    const r = await client.graphql<{ metafieldsDelete: { userErrors: { message: string }[] } }>(
      MUT, { metafields: identifiers.slice(i, i + BATCH) })
    errors.push(...r.metafieldsDelete.userErrors.map(u => u.message))
  }
  return errors
}

async function defaultTemplate(client: ShopifyClient, ids: string[]): Promise<string[]> {
  const errors: string[] = []
  const MUT = `
    mutation($product: ProductUpdateInput!) {
      productUpdate(product: $product) { product { id templateSuffix } userErrors { field message } }
    }`
  // productUpdate takes one product per call; "" is how Shopify spells "use the default template".
  // The suffix is read back rather than assumed — a silent no-op here would leave the launch PDP live.
  for (const id of ids) {
    const r = await client.graphql<{ productUpdate: { product: { id: string; templateSuffix: string | null } | null; userErrors: { message: string }[] } }>(
      MUT, { product: { id, templateSuffix: '' } })
    errors.push(...r.productUpdate.userErrors.map(u => u.message))
    const left = r.productUpdate.product?.templateSuffix
    if (left) errors.push(`${id}: template is still "${left}"`)
  }
  return errors
}

// POST { action, ids, tag? } — end a pre-launch: restore price, reset template, or both.
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = (await req.json()) as Body
    const ids = (body.ids ?? []).filter(id => typeof id === 'string' && id.startsWith('gid://'))
    if (!ids.length) return NextResponse.json({ error: 'No products selected' }, { status: 400 })
    if (!['restore-price', 'default-template', 'end-prelaunch'].includes(body.action)) {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }

    const client = clientFromEnv()
    const errors: string[] = []
    if (body.action !== 'default-template') errors.push(...await restorePrice(client, ids))
    if (body.action !== 'restore-price') errors.push(...await defaultTemplate(client, ids))
    if (errors.length) return NextResponse.json({ error: errors.join('; ') }, { status: 400 })

    // Keep the pricing tool's "live pre-launch prices" panel honest — it reads this log, not Shopify.
    let history: HistoryEntry[] = []
    if (body.action !== 'default-template' && body.tag) {
      try {
        history = await appendHistory(client, {
          ts: new Date().toISOString(),
          user: user.name,
          action: 'clear',
          tag: body.tag,
          count: ids.length,
        })
      } catch { /* history is best-effort */ }
    }

    const what = body.action === 'restore-price' ? 'Pre-Launch Pricing Cleared'
      : body.action === 'default-template' ? 'Pre-Launch Template Reset'
      : 'Pre-Launch Ended'
    logChange(user.name, user.role, what,
      `${body.tag ? `${body.tag} — ` : ''}${ids.length} product(s)${body.action !== 'default-template' ? ', real price restored' : ''}${body.action !== 'restore-price' ? ', template set to Default' : ''}`,
      { history: { area: 'prelaunch', subject: body.tag ? `Checklist · ${body.tag}` : 'Checklist' } })

    return NextResponse.json({ ok: true, count: ids.length, history, active: activeTags(history) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Operation failed' }, { status: 500 })
  }
}
