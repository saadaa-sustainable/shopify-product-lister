import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { uploadImageToFiles } from '@/lib/shopify-files'
import { mainTheme, readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import { styleTagOf } from '@/lib/prelaunch'
import { classify } from '@/lib/home-pills'
import {
  SETTINGS_FILE, NAV_NAMESPACE, NAV_KEY, splitSettings, joinSettings, navSection, navTree,
  suggestTarget, insertItem, removeItem, parseDrafts, upsertDraft, removeDraft, isReady,
  labelFromCollection, type NavDraft,
} from '@/lib/nav-entries'

export const runtime = 'nodejs'

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const ALLOWED_MIME = ['image/webp', 'image/jpeg', 'image/png']

/**
 * Drawer-menu entries for a launch.
 *
 * Drafts live in a shop metafield and are invisible to the storefront; publishing writes the real
 * `category_item` block into the mobile-app-nav section. So an entry is "hidden by default" by
 * simply not existing in the theme yet — no half-finished block for the drawer to render.
 */

async function readDrafts(client: ShopifyClient): Promise<{ shopId: string; drafts: NavDraft[] }> {
  const d = await client.graphql<{ shop: { id: string; mf: { value: string } | null } }>(
    `{ shop { id mf: metafield(namespace: "${NAV_NAMESPACE}", key: "${NAV_KEY}") { value } } }`)
  return { shopId: d.shop.id, drafts: parseDrafts(d.shop.mf?.value) }
}

async function saveDrafts(client: ShopifyClient, shopId: string, drafts: NavDraft[]): Promise<void> {
  const d = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
    { m: [{ ownerId: shopId, namespace: NAV_NAMESPACE, key: NAV_KEY, type: 'json', value: JSON.stringify(drafts) }] })
  if (d.metafieldsSet.userErrors.length) throw new Error(d.metafieldsSet.userErrors.map(u => u.message).join('; '))
}

async function readSettings(client: ShopifyClient) {
  const theme = await mainTheme(client)
  const raw = (await readThemeFiles(client, theme.id, [SETTINGS_FILE])).get(SETTINGS_FILE)
  if (!raw) throw new Error(`${SETTINGS_FILE} not found on ${theme.name}`)
  const { banner, doc } = splitSettings(raw)
  const section = navSection(doc)
  if (!section) throw new Error('mobile-app-nav section not found in settings_data.json')
  return { theme, banner, doc, section }
}

/**
 * The narrow per-code collection, not a roll-up like Behtar Cotton.
 *
 * `collections(query:)` searches titles — a code like SDCCP never appears in one — so this walks
 * every collection (~290, 2 pages) and matches on the smart-collection RULES instead. The smallest
 * matching collection is the per-code one; the 70-product roll-ups sort last.
 */
async function collectionForCode(client: ShopifyClient, code: string) {
  type Node = { title: string; handle: string; productsCount: { count: number } | null; ruleSet: { rules: { condition: string }[] } | null }
  const hits: Node[] = []
  let cursor: string | null = null
  do {
    const d: { collections: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Node[] } } =
      await client.graphql(`query($cursor: String) {
        collections(first: 250, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes { title handle productsCount { count } ruleSet { rules { condition } } }
        } }`, { cursor })
    for (const c of d.collections.nodes) {
      if ((c.ruleSet?.rules ?? []).some(r => (r.condition || '').trim().toUpperCase() === code)) hits.push(c)
    }
    cursor = d.collections.pageInfo.hasNextPage ? d.collections.pageInfo.endCursor : null
  } while (cursor)
  return hits.sort((a, b) => (a.productsCount?.count ?? 0) - (b.productsCount?.count ?? 0))[0] ?? null
}

// GET — the live drawer tree plus every Lister draft.
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const client = clientFromEnv()
    const [{ theme, section }, { drafts }] = await Promise.all([readSettings(client), readDrafts(client)])
    return NextResponse.json({ theme: theme.name, tree: navTree(section), drafts })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Read failed' }, { status: 500 })
  }
}

type Body =
  | { action: 'queue'; tag: string }
  | { action: 'publish-all'; ids: string[] }
  | { action: 'update'; draft: NavDraft }
  | { action: 'image'; id: string; filename: string; mimeType: string; base64: string }
  | { action: 'publish'; id: string }
  | { action: 'unpublish'; id: string }
  | { action: 'discard'; id: string }

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = (await req.json()) as Body
    const client = clientFromEnv()
    const { shopId, drafts } = await readDrafts(client)
    let next = drafts
    let note: string
    let tree = null as ReturnType<typeof navTree> | null

    if (body.action === 'queue') {
      const code = styleTagOf([body.tag?.trim() ?? ''])
      if (!code) return NextResponse.json({ error: `"${body.tag}" is not a style code` }, { status: 400 })
      if (drafts.some(d => d.code === code)) {
        return NextResponse.json({ error: `${code} is already queued for the nav` }, { status: 409 })
      }
      const prods = await client.graphql<{ products: { nodes: { tags: string[] }[] } }>(
        `query($q: String!) { products(first: 30, query: $q) { nodes { tags } } }`, { q: `tag:${code}` })
      const union = new Set<string>()
      for (const n of prods.products.nodes) for (const t of n.tags) union.add(t)
      if (!union.size) return NextResponse.json({ error: `No products carry tag "${code}"` }, { status: 404 })
      const { gender, part } = classify([...union])
      const col = await collectionForCode(client, code)
      if (!col) return NextResponse.json({ error: `${code} has no collection of its own to link to` }, { status: 409 })
      const { section } = await readSettings(client)
      tree = navTree(section)
      const draft: NavDraft = {
        id: `${code}-${Date.now().toString(36)}`,
        code,
        title: labelFromCollection(col.title),
        handle: col.handle,
        imageUrl: '',
        imageRef: '',
        badge: 'NEW',
        target: (gender ? suggestTarget(tree, gender, part ?? 'top') : null) ?? '',
        createdBy: user.name,
        createdAt: new Date().toISOString(),
      }
      next = upsertDraft(drafts, draft)
      note = `${code} queued for the nav as "${draft.title}" — needs an image before it can go live`
    } else if (body.action === 'update') {
      const d = body.draft
      if (!d?.id || !drafts.some(x => x.id === d.id)) return NextResponse.json({ error: 'No such draft' }, { status: 404 })
      next = upsertDraft(drafts, {
        ...d,
        title: String(d.title ?? '').trim(),
        handle: String(d.handle ?? '').trim().replace(/^.*\/collections\//, ''),
        badge: String(d.badge ?? '').trim(),
        target: String(d.target ?? '').trim(),
      })
      note = `nav draft "${d.title}" updated`
    } else if (body.action === 'image') {
      const target = drafts.find(d => d.id === body.id)
      if (!target) return NextResponse.json({ error: 'No such draft' }, { status: 404 })
      if (!ALLOWED_MIME.includes(body.mimeType)) {
        return NextResponse.json({ error: `Use ${ALLOWED_MIME.join(', ')}` }, { status: 400 })
      }
      const bytes = Buffer.from(body.base64.replace(/^data:[^,]+,/, ''), 'base64')
      if (!bytes.length) return NextResponse.json({ error: 'Empty file' }, { status: 400 })
      if (bytes.length > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: `Image is ${(bytes.length / 1048576).toFixed(1)}MB — keep it under 3MB` }, { status: 400 })
      }
      const filename = (body.filename || `nav-${target.id}.webp`).replace(/[^\w.-]/g, '-')
      const { url, storedName } = await uploadImageToFiles(client, {
        filename, mimeType: body.mimeType, bytes, alt: target.title,
      })
      // The block's image_picker stores a shopify:// reference, not a CDN url.
      next = upsertDraft(drafts, { ...target, imageUrl: url, imageRef: `shopify://shop_images/${storedName}` })
      note = `image attached to nav draft "${target.title}"`
    } else if (body.action === 'publish-all') {
      // One settings write for the whole batch — sequential single publishes would race on the file.
      const targets = drafts.filter(d => body.ids.includes(d.id) && !d.publishedBlockId)
      const ready = targets.filter(isReady)
      if (!ready.length) {
        return NextResponse.json({ error: 'Nothing ready — drafts need a title, a collection, a group and an image' }, { status: 400 })
      }
      const { theme, banner, doc, section } = await readSettings(client)
      const placed: string[] = []
      next = drafts
      for (const d of ready) {
        const blockId = insertItem(section, d)
        next = upsertDraft(next, { ...d, publishedBlockId: blockId })
        placed.push(d.title)
      }
      await writeThemeFile(client, theme.id, SETTINGS_FILE, joinSettings(banner, doc), { actor: user.name })
      tree = navTree(section)
      const left = targets.length - ready.length
      note = `${placed.length} entr${placed.length === 1 ? 'y' : 'ies'} added to the drawer menu: ${placed.join(', ')}${left ? ` — ${left} skipped (not ready)` : ''}`
    } else if (body.action === 'publish' || body.action === 'unpublish') {
      const target = drafts.find(d => d.id === body.id)
      if (!target) return NextResponse.json({ error: 'No such draft' }, { status: 404 })
      const { theme, banner, doc, section } = await readSettings(client)
      if (body.action === 'publish') {
        if (target.publishedBlockId) return NextResponse.json({ error: 'Already in the nav' }, { status: 409 })
        if (!isReady(target)) {
          return NextResponse.json({ error: 'Needs a title, a collection, a group and an image before it can go live' }, { status: 400 })
        }
        const blockId = insertItem(section, target)
        await writeThemeFile(client, theme.id, SETTINGS_FILE, joinSettings(banner, doc), { actor: user.name })
        next = upsertDraft(drafts, { ...target, publishedBlockId: blockId })
        const group = navTree(section).find(n => n.id === target.target)
        note = `"${target.title}" added to the drawer menu under ${group?.path ?? target.target}`
      } else {
        if (!target.publishedBlockId) return NextResponse.json({ error: 'Not in the nav' }, { status: 409 })
        removeItem(section, target.publishedBlockId)
        await writeThemeFile(client, theme.id, SETTINGS_FILE, joinSettings(banner, doc), { actor: user.name })
        next = upsertDraft(drafts, { ...target, publishedBlockId: undefined })
        note = `"${target.title}" removed from the drawer menu`
      }
      tree = navTree(section)
    } else if (body.action === 'discard') {
      const target = drafts.find(d => d.id === body.id)
      if (!target) return NextResponse.json({ error: 'No such draft' }, { status: 404 })
      if (target.publishedBlockId) {
        return NextResponse.json({ error: 'Remove it from the nav first' }, { status: 409 })
      }
      next = removeDraft(drafts, body.id)
      note = `nav draft "${target.title}" discarded`
    } else {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }

    await saveDrafts(client, shopId, next)
    logChange(user.name, user.role, 'Storefront Nav — drawer menu', note, { history: { area: 'prelaunch', subject: 'Drawer menu' } })
    if (!tree) tree = navTree((await readSettings(client)).section)
    return NextResponse.json({ ok: true, drafts: next, tree, note })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Operation failed' }, { status: 500 })
  }
}
