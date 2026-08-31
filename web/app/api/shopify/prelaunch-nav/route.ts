import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { uploadImageToFiles } from '@/lib/shopify-files'
import { styleTagOf } from '@/lib/prelaunch'
import { classify } from '@/lib/home-pills'
import {
  NAV_NAMESPACE, NAV_KEY, NAV_GROUPS, parseEntries, upsertEntry, removeEntry, isGroup, groupFor,
  labelFromCollection, type NavEntry,
} from '@/lib/nav-entries'

export const runtime = 'nodejs'

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const ALLOWED_MIME = ['image/webp', 'image/jpeg', 'image/png']

async function readEntries(client: ShopifyClient): Promise<{ shopId: string; entries: NavEntry[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAV_NAMESPACE}", key: "${NAV_KEY}") { value } } }`)
  return { shopId: d.shop.id, entries: parseEntries(d.shop.mf?.value) }
}

async function saveEntries(client: ShopifyClient, shopId: string, entries: NavEntry[]): Promise<void> {
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAV_NAMESPACE, key: NAV_KEY, type: 'json', value: JSON.stringify(entries) }] })
  if (d.metafieldsSet.userErrors.length) throw new Error(d.metafieldsSet.userErrors.map(u => u.message).join('; '))
}

/** Collections whose rule is exactly this style code — the per-code collection a nav entry links to. */
async function collectionsForCode(client: ShopifyClient, code: string) {
  const d = await client.graphql<{
    collections: { nodes: { title: string; handle: string; productsCount: { count: number }; ruleSet: { rules: { condition: string }[] } | null }[] }
  }>(`query($q: String!) {
        collections(first: 50, query: $q) {
          nodes { title handle productsCount { count } ruleSet { rules { condition } } }
        }
      }`, { q: code })
  return d.collections.nodes
    .filter(c => (c.ruleSet?.rules ?? []).some(r => (r.condition || '').trim().toUpperCase() === code))
    // the per-code collection is the narrow one; the roll-ups (Behtar Cotton, 70 products) are not it
    .sort((a, b) => a.productsCount.count - b.productsCount.count)
}

// GET — every managed entry, plus the groups the theme has a hook for.
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { entries } = await readEntries(clientFromEnv())
    return NextResponse.json({ entries, groups: NAV_GROUPS })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Read failed' }, { status: 500 })
  }
}

type Body =
  | { action: 'queue'; tag: string }
  | { action: 'update'; entry: NavEntry }
  | { action: 'remove'; id: string }
  | { action: 'image'; id: string; filename: string; mimeType: string; base64: string }

// POST — queue a launch code into the nav (hidden), edit an entry, attach its avatar, or drop it.
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = (await req.json()) as Body
    const client = clientFromEnv()
    const { shopId, entries } = await readEntries(client)
    let next: NavEntry[]
    let note: string

    if (body.action === 'queue') {
      const code = styleTagOf([body.tag?.trim() ?? ''])
      if (!code) return NextResponse.json({ error: `"${body.tag}" is not a style code` }, { status: 400 })
      if (entries.some(e => e.code === code)) {
        return NextResponse.json({ error: `${code} is already queued in the nav` }, { status: 409 })
      }
      const prods = await client.graphql<{ products: { nodes: { tags: string[] }[] } }>(
        `query($q: String!) { products(first: 30, query: $q) { nodes { tags } } }`, { q: `tag:${code}` })
      const union = new Set<string>()
      for (const n of prods.products.nodes) for (const t of n.tags) union.add(t)
      if (!union.size) return NextResponse.json({ error: `No products carry tag "${code}"` }, { status: 404 })
      const { gender, part } = classify([...union])
      if (!gender) {
        return NextResponse.json({ error: `${code}'s products are not tagged Women or Men, so the nav group is unknown` }, { status: 409 })
      }
      const cols = await collectionsForCode(client, code)
      if (!cols.length) {
        return NextResponse.json({ error: `${code} has no collection of its own to link to — create one first` }, { status: 409 })
      }
      const col = cols[0]
      // Created hidden and image-less on purpose: the storefront skips it until both are fixed here.
      const entry: NavEntry = {
        id: `${code}-${Date.now().toString(36)}`,
        group: groupFor(gender, part ?? 'top'),
        label: labelFromCollection(col.title),
        handle: col.handle,
        image: '',
        badge: 'NEW',
        hidden: true,
        code,
        createdBy: user.name,
        createdAt: new Date().toISOString(),
      }
      next = upsertEntry(entries, entry)
      note = `${code} queued into the nav as "${entry.label}" → /collections/${entry.handle} (hidden, awaiting avatar)`
    } else if (body.action === 'update') {
      const e = body.entry
      if (!e?.id || !isGroup(String(e.group))) return NextResponse.json({ error: 'Bad entry' }, { status: 400 })
      if (!entries.some(x => x.id === e.id)) return NextResponse.json({ error: 'No such entry' }, { status: 404 })
      if (e.hidden === false && !String(e.image ?? '').trim()) {
        return NextResponse.json({ error: 'Add an avatar image before showing this entry' }, { status: 400 })
      }
      next = upsertEntry(entries, {
        ...e,
        label: String(e.label ?? '').trim(),
        handle: String(e.handle ?? '').trim(),
        image: String(e.image ?? '').trim(),
        badge: String(e.badge ?? '').trim(),
        hidden: e.hidden !== false,
      })
      note = `nav entry "${e.label}" updated — ${e.hidden === false ? 'now SHOWING' : 'hidden'}`
    } else if (body.action === 'image') {
      const target = entries.find(e => e.id === body.id)
      if (!target) return NextResponse.json({ error: 'No such entry' }, { status: 404 })
      if (!ALLOWED_MIME.includes(body.mimeType)) {
        return NextResponse.json({ error: `Use ${ALLOWED_MIME.join(', ')}` }, { status: 400 })
      }
      const bytes = Buffer.from(body.base64.replace(/^data:[^,]+,/, ''), 'base64')
      if (!bytes.length) return NextResponse.json({ error: 'Empty file' }, { status: 400 })
      if (bytes.length > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: `Image is ${(bytes.length / 1048576).toFixed(1)}MB — keep it under 3MB` }, { status: 400 })
      }
      const url = await uploadImageToFiles(client, {
        filename: body.filename || `nav-${target.id}.webp`, mimeType: body.mimeType, bytes, alt: target.label,
      })
      // Still hidden — uploading an avatar is the review step, not the go-live step.
      next = upsertEntry(entries, { ...target, image: url })
      note = `avatar uploaded for nav entry "${target.label}"`
    } else if (body.action === 'remove') {
      const target = entries.find(e => e.id === body.id)
      if (!target) return NextResponse.json({ error: 'No such entry' }, { status: 404 })
      next = removeEntry(entries, body.id)
      note = `nav entry "${target.label}" removed`
    } else {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }

    await saveEntries(client, shopId, next)
    logChange(user.name, user.role, 'Storefront Nav — managed entry', note)
    return NextResponse.json({ ok: true, entries: next, note })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Operation failed' }, { status: 500 })
  }
}
