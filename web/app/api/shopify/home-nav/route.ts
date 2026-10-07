import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { uploadImageToFiles } from '@/lib/shopify-files'
import { mainTheme, readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import {
  SETTINGS_FILE, splitSettings, joinSettings, navSection, navTree, updateItem, removeItem,
  insertItem, navRows, appendBlock, moveBlock, removeBlockTree, applyOrder, updateBlock,
  type NavDraft, type NavKind, type NewBlock,
} from '@/lib/nav-entries'
import { appendNavPush, readNavHistory, type NavPush } from '@/lib/nav-history'
import type { NavStage } from '@/lib/nav-stage'
import {
  collectNavStats, rankNav, applyRank, readRankHidden, writeRankHidden, readRankKeep, writeRankKeep,
  type HiddenEntry, type KeepEntry,
} from '@/lib/nav-rank'

export const runtime = 'nodejs'
// rank-preview / rank-apply page through every ranked collection's products.
export const maxDuration = 300

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const ALLOWED_MIME = ['image/webp', 'image/jpeg', 'image/png']

/**
 * The Home Nav editor: the WHOLE drawer menu, not just launch drafts.
 *
 * Every action re-reads config/settings_data.json, applies one change, writes it back — so two
 * people editing different items do not clobber each other any worse than the theme editor does.
 */

async function readSettings(client: ShopifyClient) {
  const theme = await mainTheme(client)
  const raw = (await readThemeFiles(client, theme.id, [SETTINGS_FILE])).get(SETTINGS_FILE)
  if (!raw) throw new Error(`${SETTINGS_FILE} not found on ${theme.name}`)
  const { banner, doc } = splitSettings(raw)
  const section = navSection(doc)
  if (!section) throw new Error('mobile-app-nav section not found in settings_data.json')
  return { theme, banner, doc, section }
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const client = clientFromEnv()
    const { theme, section } = await readSettings(client)
    const [history, rankHidden, rankKeep] = await Promise.all([
      readNavHistory(client).then(h => h.history).catch(() => []),
      readRankHidden(client).then(h => h.entries).catch(() => [] as HiddenEntry[]),
      readRankKeep(client).then(h => h.entries).catch(() => [] as KeepEntry[]),
    ])
    // The signed-in email scopes the browser's staging stash, so two people never adopt
    // each other's half-finished drawer.
    // trustText: the drawer's bottom badge, so the editor's phone preview matches the storefront.
    const trustText = String((section as { settings?: Record<string, unknown> }).settings?.trust_text ?? '')
    return NextResponse.json({ theme: theme.name, tree: navTree(section), rows: navRows(section), history, rankHidden, rankKeep, owner: user.email, trustText })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Read failed' }, { status: 500 })
  }
}

type Body =
  | { action: 'update'; blockId: string; title?: string; handle?: string; badge?: string; imageRef?: string }
  | { action: 'update-many'; items: { blockId: string; title?: string; handle?: string; badge?: string; imageRef?: string }[] }
  | { action: 'remove'; blockId: string }
  | { action: 'add'; target: string; title: string; handle: string; badge: string; imageRef: string }
  | { action: 'image'; filename: string; mimeType: string; base64: string; alt?: string }
  // The whole block vocabulary, not just items: a parent accordion, a sub
  // accordion, an in-parent link with an image, or an image-less top-level row.
  | { action: 'add-block'; kind: NavKind; title: string; url?: string; imageRef?: string
      badge?: string; content?: string; openByDefault?: boolean; parentId?: string }
  | { action: 'remove-block'; blockId: string }
  | { action: 'move'; blockId: string; dir: 'up' | 'down' }
  // A whole drag-and-drop session lands in ONE write: the browser sends the
  // order it built, the server checks it is a permutation before applying it.
  | { action: 'reorder'; order: string[] }
  | { action: 'update-block'; blockId: string; title?: string; url?: string; badge?: string
      imageRef?: string; content?: string; openByDefault?: boolean }
  // The whole staged session in ONE theme write: removes, then adds, then edits, then order.
  | { action: 'push'; stage: NavStage }
  // Which collection handles in the drawer no longer resolve — a dead row is invisible
  // until a shopper taps it.
  | { action: 'check-links'; collections: string[]; pages: string[] }
  // Search one kind of Shopify resource for the link picker, the way the theme editor does.
  | { action: 'search-resources'; resource: string; q?: string }
  // "Sort by best sellers + stock" (lib/nav-rank.ts). Preview writes nothing; apply re-reads,
  // ranks every sub-list, sets Best Seller badges, hides 0-stock collections, un-hides its own.
  | { action: 'rank-preview' }
  | { action: 'rank-apply' }
  // "Show again" on one row the ranking hid — only rows in custom.nav_rank_hidden, never a
  // manual hide. keep = also add it to custom.nav_rank_keep ("Never auto-hide this link").
  | { action: 'rank-unhide'; blockId: string; keep?: boolean }
  // Drop a row from custom.nav_rank_keep, so the ranking may hide it again.
  | { action: 'rank-keep-remove'; blockId: string }

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = (await req.json()) as Body
    const client = clientFromEnv()

    // Image upload stands alone: it only puts a file in Shopify Files and hands back the
    // shopify:// reference — the nav itself does not change until the caller saves the item.
    if (body.action === 'search-resources') {
      const q = (body.q ?? '').trim()
      const term = q ? `title:*${q}* OR handle:*${q}*` : null
      type Hit = { title: string; handle: string; url: string; detail?: string; image?: string | null }
      const hits: Hit[] = []
      try {
        switch (body.resource) {
          case 'collection': {
            const d = await client.graphql<{ collections: { nodes: { title: string; handle: string; image: { url: string } | null; productsCount: { count: number } | null }[] } }>(
              `query($q: String) { collections(first: 30, query: $q, sortKey: TITLE) { nodes { title handle image { url(transform: { maxWidth: 80 }) } productsCount { count } } } }`, { q: term })
            for (const n of d.collections.nodes) hits.push({ title: n.title, handle: n.handle, url: `shopify://collections/${n.handle}`, image: n.image?.url ?? null, detail: n.productsCount ? `${n.productsCount.count} products` : undefined })
            break
          }
          case 'product': {
            const d = await client.graphql<{ products: { nodes: { title: string; handle: string; status: string; featuredImage: { url: string } | null }[] } }>(
              `query($q: String) { products(first: 30, query: $q, sortKey: TITLE) { nodes { title handle status featuredImage { url(transform: { maxWidth: 80 }) } } } }`, { q: term })
            for (const n of d.products.nodes) hits.push({ title: n.title, handle: n.handle, url: `shopify://products/${n.handle}`, image: n.featuredImage?.url ?? null, detail: n.status === 'ACTIVE' ? undefined : n.status.toLowerCase() })
            break
          }
          case 'page': {
            const d = await client.graphql<{ pages: { nodes: { title: string; handle: string }[] } }>(
              `query($q: String) { pages(first: 50, query: $q) { nodes { title handle } } }`, { q: term })
            for (const n of d.pages.nodes) hits.push({ title: n.title, handle: n.handle, url: `shopify://pages/${n.handle}` })
            break
          }
          case 'blog': {
            const d = await client.graphql<{ blogs: { nodes: { title: string; handle: string }[] } }>(
              `query($q: String) { blogs(first: 50, query: $q) { nodes { title handle } } }`, { q: term })
            for (const n of d.blogs.nodes) hits.push({ title: n.title, handle: n.handle, url: `shopify://blogs/${n.handle}` })
            break
          }
          case 'article': {
            // Articles do not accept a handle: filter, so the bare term is used as a
            // full-text search — the OR form silently returned nothing.
            const d = await client.graphql<{ articles: { nodes: { title: string; handle: string; blog: { handle: string } | null }[] } }>(
              `query($q: String) { articles(first: 30, query: $q) { nodes { title handle blog { handle } } } }`, { q: q || null })
            for (const n of d.articles.nodes) {
              const blog = n.blog?.handle
              if (!blog) continue
              hits.push({ title: n.title, handle: n.handle, url: `/blogs/${blog}/${n.handle}`, detail: blog })
            }
            break
          }
          case 'policy': {
            // Reading the shop's policies needs read_legal_policies, which this app does not
            // hold. Their paths are fixed by Shopify, so the standard set is offered directly.
            const POLICIES: [string, string][] = [
              ['Refund policy', '/policies/refund-policy'],
              ['Privacy policy', '/policies/privacy-policy'],
              ['Terms of service', '/policies/terms-of-service'],
              ['Shipping policy', '/policies/shipping-policy'],
              ['Terms of sale', '/policies/terms-of-sale'],
              ['Contact information', '/policies/contact-information'],
              ['Legal notice', '/policies/legal-notice'],
            ]
            for (const [title, path] of POLICIES) {
              if (q && !title.toLowerCase().includes(q.toLowerCase())) continue
              hits.push({ title, handle: path, url: path })
            }
            break
          }
          default:
            return NextResponse.json({ error: 'Unknown resource' }, { status: 400 })
        }
      } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : 'Search failed' }, { status: 502 })
      }
      return NextResponse.json({ hits })
    }

    if (body.action === 'check-links') {
      // Collections and pages are different resources. Checking every non-http target against
      // collections flagged all seven shopify://pages rows in the drawer as dead.
      const missing: string[] = []
      const lookup = async (handles: string[], field: 'collections' | 'pages') => {
        const wanted = Array.from(new Set(handles.map(h => h.trim()).filter(Boolean))).slice(0, 250)
        for (let i = 0; i < wanted.length; i += 20) {
          const chunk = wanted.slice(i, i + 20)
          const q = chunk.map(h => `handle:${JSON.stringify(h)}`).join(' OR ')
          try {
            const d = await client.graphql<Record<string, { nodes: { handle: string }[] }>>(
              `query($q: String) { ${field}(first: 250, query: $q) { nodes { handle } } }`, { q })
            const found = new Set((d[field]?.nodes ?? []).map(n => n.handle))
            for (const h of chunk) if (!found.has(h)) missing.push(h)
          } catch { /* a lookup failure must never mark a live row dead */ }
        }
      }
      await lookup(body.collections ?? [], 'collections')
      await lookup(body.pages ?? [], 'pages')

      // The drawer skips any item whose collection shows no products online — the theme does
      // `if collection.products_count == 0 ... continue`. A collection full of drafts counts
      // as zero there, so the row silently never renders and nothing said so.
      const empty: string[] = []
      const wanted = Array.from(new Set((body.collections ?? []).map(h => h.trim()).filter(Boolean)))
        .filter(h => !missing.includes(h))
        .slice(0, 120)
      let onlineStore: string | null = null
      try {
        const pubs = await client.graphql<{ publications: { nodes: { id: string; name: string }[] } }>(
          `{ publications(first: 20) { nodes { id name } } }`)
        onlineStore = pubs.publications.nodes.find(p => p.name === 'Online Store')?.id ?? null
      } catch { /* without it, visibility simply is not reported */ }

      if (onlineStore) {
        for (let i = 0; i < wanted.length; i += 10) {
          const chunk = wanted.slice(i, i + 10)
          await Promise.all(chunk.map(async handle => {
            try {
              const d = await client.graphql<{ collections: { nodes: { handle: string; products: { nodes: { status: string; publishedOnPublication: boolean }[] } }[] } }>(
                `query($q: String, $p: ID!) { collections(first: 1, query: $q) { nodes { handle
                   products(first: 30) { nodes { status publishedOnPublication(publicationId: $p) } } } } }`,
                { q: `handle:${JSON.stringify(handle)}`, p: onlineStore })
              const node = d.collections.nodes[0]
              if (!node) return
              const visible = node.products.nodes.some(p => p.status === 'ACTIVE' && p.publishedOnPublication)
              if (!visible) empty.push(handle)
            } catch { /* a lookup failure must never mark a live row hidden */ }
          }))
        }
      }

      return NextResponse.json({ missing, empty })
    }

    if (body.action === 'image') {
      if (!ALLOWED_MIME.includes(body.mimeType)) {
        return NextResponse.json({ error: `Use ${ALLOWED_MIME.join(', ')}` }, { status: 400 })
      }
      const bytes = Buffer.from(body.base64.replace(/^data:[^,]+,/, ''), 'base64')
      if (!bytes.length) return NextResponse.json({ error: 'Empty file' }, { status: 400 })
      if (bytes.length > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: `Image is ${(bytes.length / 1048576).toFixed(1)}MB — keep it under 3MB` }, { status: 400 })
      }
      const filename = (body.filename || 'nav-item.webp').replace(/[^\w.-]/g, '-')
      const { url, storedName } = await uploadImageToFiles(client, {
        filename, mimeType: body.mimeType, bytes, alt: body.alt ?? '',
      })
      return NextResponse.json({ ok: true, imageUrl: url, imageRef: `shopify://shop_images/${storedName}` })
    }

    const { theme, banner, doc, section } = await readSettings(client)
    let note: string
    const pushId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const titleOf = (id: string) => String(section.blocks[id]?.settings?.title ?? id)

    if (body.action === 'rank-preview' || body.action === 'rank-apply') {
      const [{ shopId, entries }, keep, stats] = await Promise.all([
        readRankHidden(client), readRankKeep(client), collectNavStats(client, section),
      ])
      const r = rankNav(section, stats, { tracked: entries, keep: keep.entries.map(e => e.blockId) })
      const report = { lists: r.lists, changed: r.changed, hide: r.hide, unhide: r.unhide, bestAdd: r.bestAdd, bestRemove: r.bestRemove }
      if (body.action === 'rank-preview') return NextResponse.json(report)

      const recordChanged = JSON.stringify(r.tracked) !== JSON.stringify(entries)
      if (!r.changed && !recordChanged) {
        return NextResponse.json({ ok: true, ...report, note: 'Drawer already in order — nothing written', rows: navRows(section), rankHidden: entries })
      }
      const changes: string[] = []
      if (r.changed) {
        for (const l of r.lists.filter(x => x.moved)) changes.push(`ranked "${l.label}" by best sellers + stock`)
        for (const id of r.bestAdd) changes.push(`"${titleOf(id)}" → Best Seller`)
        for (const id of r.bestRemove) changes.push(`"${titleOf(id)}" Best Seller removed`)
        for (const id of r.hide) changes.push(`hid "${titleOf(id)}" (${r.tracked.find(e => e.blockId === id)?.reason ?? '0 stock'})`)
        for (const id of r.unhide) changes.push(`un-hid "${titleOf(id)}" (stock back)`)
        applyRank(section, r)
        // Theme first: if the record write then fails, a hidden row is only un-tracked (stays hidden,
        // un-hide by hand) — never tracked-but-not-hidden, which could later un-hide a manual hide.
        await writeThemeFile(client, theme.id, SETTINGS_FILE, joinSettings(banner, doc), { actor: user.name })
      }
      let warning: string | undefined
      if (recordChanged) {
        try { await writeRankHidden(client, shopId, r.tracked) }
        catch (e) { warning = `Menu written, but the hidden-rows record (custom.nav_rank_hidden) failed: ${e instanceof Error ? e.message : e}` }
      }
      note = changes.length ? `drawer sort by best sellers + stock — ${changes.join('; ')}` : 'hidden-rows record tidied'
      if (r.changed) {
        void appendNavPush(client, {
          id: pushId(), ts: new Date().toISOString(), user: user.name || user.email, theme: theme.name, changes,
          edited: r.hide.length + r.unhide.length + r.bestAdd.length + r.bestRemove.length, added: 0, removed: 0, reordered: true,
        }).catch(() => {})
      }
      logChange(user.name, user.role, 'Home Nav — drawer menu', note)
      const history = await readNavHistory(client).then(h => h.history).catch(() => [])
      return NextResponse.json({ ok: true, ...report, note, warning, tree: navTree(section), rows: navRows(section), history, rankHidden: r.tracked })
    }

    if (body.action === 'rank-unhide') {
      const [{ shopId, entries }, keep] = await Promise.all([readRankHidden(client), readRankKeep(client)])
      const entry = entries.find(e => e.blockId === body.blockId)
      if (!entry) return NextResponse.json({ error: 'That row was not hidden by the stock ranking — leaving it alone.' }, { status: 404 })
      const exists = !!section.blocks[entry.blockId]
      if (exists) {
        updateBlock(section, entry.blockId, { disabled: false })
        await writeThemeFile(client, theme.id, SETTINGS_FILE, joinSettings(banner, doc), { actor: user.name })
      }
      const rest = entries.filter(e => e.blockId !== entry.blockId)
      await writeRankHidden(client, shopId, rest)
      let rankKeep = keep.entries
      if (body.keep && exists && !rankKeep.some(k => k.blockId === entry.blockId)) {
        rankKeep = [...rankKeep, { blockId: entry.blockId, title: entry.title, keptAt: new Date().toISOString(), by: user.email || user.name }]
        await writeRankKeep(client, shopId, rankKeep)
      }
      note = exists
        ? `drawer "${entry.title}" shown again (was hidden: ${entry.reason})${body.keep ? ' — never auto-hide' : ''}`
        : `hidden-rows record: dropped "${entry.title}" (block no longer exists)`
      if (exists) {
        void appendNavPush(client, {
          id: pushId(), ts: new Date().toISOString(), user: user.name || user.email, theme: theme.name,
          changes: [note], edited: 1, added: 0, removed: 0, reordered: false,
        }).catch(() => {})
      }
      logChange(user.name, user.role, 'Home Nav — drawer menu', note)
      const history = await readNavHistory(client).then(h => h.history).catch(() => [])
      return NextResponse.json({ ok: true, note, tree: navTree(section), rows: navRows(section), history, rankHidden: rest, rankKeep })
    }

    if (body.action === 'rank-keep-remove') {
      const { shopId, entries } = await readRankKeep(client)
      const entry = entries.find(e => e.blockId === body.blockId)
      if (!entry) return NextResponse.json({ error: 'That row is not on the never-auto-hide list.' }, { status: 404 })
      const rankKeep = entries.filter(e => e.blockId !== body.blockId)
      await writeRankKeep(client, shopId, rankKeep)
      note = `"${entry.title || titleOf(entry.blockId)}" removed from never-auto-hide`
      logChange(user.name, user.role, 'Home Nav — drawer menu', note)
      return NextResponse.json({ ok: true, note, rankKeep })
    }

    if (body.action === 'update-many') {
      // Push All: every staged edit applied in ONE settings write.
      const items = (body.items ?? []).filter(i => typeof i?.blockId === 'string')
      if (!items.length) return NextResponse.json({ error: 'Nothing to push' }, { status: 400 })
      const applied: string[] = []
      const gone: string[] = []
      for (const i of items) {
        const before = navTree(section).flatMap(n => n.items).find(x => x.id === i.blockId)
        if (updateItem(section, i.blockId, { title: i.title, handle: i.handle, badge: i.badge, imageRef: i.imageRef })) {
          applied.push(i.title ?? before?.title ?? i.blockId)
        } else {
          gone.push(i.blockId)
        }
      }
      if (!applied.length) return NextResponse.json({ error: 'None of those items exist any more' }, { status: 404 })
      note = `${applied.length} drawer item(s) pushed: ${applied.join(', ')}${gone.length ? ` — ${gone.length} no longer exist` : ''}`
    } else if (body.action === 'update') {
      const before = navTree(section).flatMap(n => n.items).find(i => i.id === body.blockId)
      if (!updateItem(section, body.blockId, {
        title: body.title, handle: body.handle, badge: body.badge, imageRef: body.imageRef,
      })) {
        return NextResponse.json({ error: 'That menu item no longer exists' }, { status: 404 })
      }
      note = `drawer item "${body.title ?? before?.title}" updated${body.badge !== undefined ? ` (badge: ${body.badge || 'removed'})` : ''}`
    } else if (body.action === 'remove') {
      const before = navTree(section).flatMap(n => n.items).find(i => i.id === body.blockId)
      if (!removeItem(section, body.blockId)) {
        return NextResponse.json({ error: 'That menu item no longer exists' }, { status: 404 })
      }
      note = `drawer item "${before?.title ?? body.blockId}" removed`
    } else if (body.action === 'add') {
      if (!body.title.trim() || !body.handle.trim() || !body.target.trim()) {
        return NextResponse.json({ error: 'Needs a label, a collection and a group' }, { status: 400 })
      }
      const draft: NavDraft = {
        id: 'manual', title: body.title.trim(), handle: body.handle.trim(),
        imageUrl: '', imageRef: body.imageRef ?? '', badge: body.badge ?? '', target: body.target,
      }
      insertItem(section, draft)
      const group = navTree(section).find(n => n.id === body.target)
      note = `drawer item "${draft.title}" added under ${group?.path ?? body.target}`
    } else if (body.action === 'add-block') {
      const title = body.title?.trim() ?? ''
      if (!title) return NextResponse.json({ error: 'Needs a label' }, { status: 400 })
      // A parent or a text accordion has no destination of its own; everything
      // else points somewhere, and only some kinds carry an image.
      const needsUrl = body.kind !== 'category_parent' && body.kind !== 'text_accordion'
      if (needsUrl && !(body.url ?? '').trim()) {
        return NextResponse.json({ error: 'Needs a collection or link' }, { status: 400 })
      }
      const spec: NewBlock = {
        kind: body.kind, title,
        url: body.url, imageRef: body.imageRef, badge: body.badge,
        content: body.content, openByDefault: body.openByDefault,
      }
      appendBlock(section, spec, body.parentId)
      const where = body.parentId
        ? navRows(section).find(r => r.id === body.parentId)?.title ?? body.parentId
        : 'the top level'
      note = `drawer ${body.kind.replace('category_', '').replace('_', ' ')} "${title}" added under ${where}`
    } else if (body.action === 'remove-block') {
      const before = navRows(section).find(r => r.id === body.blockId)
      const gone = removeBlockTree(section, body.blockId)
      if (!gone.length) return NextResponse.json({ error: 'That block no longer exists' }, { status: 404 })
      note = `drawer "${before?.title ?? body.blockId}" removed`
        + (gone.length > 1 ? ` with ${gone.length - 1} nested block(s)` : '')
    } else if (body.action === 'update-block') {
      if (!updateBlock(section, body.blockId, body)) {
        return NextResponse.json({ error: 'That row is no longer in the menu — reload and try again.' }, { status: 409 })
      }
      note = `drawer "${body.title ?? body.blockId}" updated`
    } else if (body.action === 'push') {
      // One read, one write: a staged session must not half-apply.
      const stage = body.stage
      const changes: string[] = []
      const titleOf = (id: string) => navRows(section).find(r => r.id === id)?.title || id

      for (const id of stage.removes ?? []) {
        const title = titleOf(id)
        const gone = removeBlockTree(section, id)
        if (gone.length) changes.push(`removed "${title}"${gone.length > 1 ? ` and ${gone.length - 1} nested row(s)` : ''}`)
      }

      // Temp ids become real ids here, so the staged order can be translated afterwards.
      const realId = new Map<string, string>()
      for (const a of stage.adds ?? []) {
        const created = appendBlock(section, {
          kind: a.kind, title: a.title, url: a.url, imageRef: a.imageRef,
          badge: a.badge, content: a.content,
        } as NewBlock, a.parentId && !a.parentId.startsWith('staged:') ? a.parentId : undefined)
        realId.set(a.tempId, created)
        changes.push(`added ${a.kind.replace(/_/g, ' ')} "${a.title}"`)
      }

      for (const [id, patch] of Object.entries(stage.edits ?? {})) {
        const target = realId.get(id) ?? id
        if (updateBlock(section, target, patch)) changes.push(`edited "${patch.title ?? titleOf(target)}"`)
      }

      if (stage.order) {
        const translated = stage.order.map(id => realId.get(id) ?? id).filter(id => section.blocks[id])
        if (translated.length && !applyOrder(section, translated)) {
          return NextResponse.json(
            { error: 'The menu changed while you were editing — reload, then push again.' }, { status: 409 })
        }
        if (translated.length) changes.push('reordered the menu')
      }

      if (!changes.length) return NextResponse.json({ error: 'Nothing staged to push' }, { status: 400 })
      note = `drawer push — ${changes.join('; ')}`

      const push: NavPush = {
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        ts: new Date().toISOString(),
        user: user.name || user.email,
        theme: theme.name,
        changes,
        edited: Object.keys(stage.edits ?? {}).length,
        added: (stage.adds ?? []).length,
        removed: (stage.removes ?? []).length,
        reordered: !!stage.order,
      }
      await writeThemeFile(client, theme.id, SETTINGS_FILE, joinSettings(banner, doc), { actor: user.name })
      void appendNavPush(client, push).catch(() => {})
      logChange(user.name, user.role, 'Home Nav — drawer menu', note)
      const history = await readNavHistory(client).then(h => h.history).catch(() => [])
      return NextResponse.json({ ok: true, tree: navTree(section), rows: navRows(section), note, history })
    } else if (body.action === 'reorder') {
      if (!Array.isArray(body.order) || body.order.length === 0) {
        return NextResponse.json({ error: 'No order given' }, { status: 400 })
      }
      if (!applyOrder(section, body.order)) {
        return NextResponse.json(
          { error: 'That order no longer matches the menu — reload and try again.' },
          { status: 409 },
        )
      }
      note = `drawer order updated (${body.order.length} blocks)`
    } else if (body.action === 'move') {
      const row = navRows(section).find(r => r.id === body.blockId)
      if (!moveBlock(section, body.blockId, body.dir)) {
        return NextResponse.json(
          { error: 'That is already the first or last in its group' }, { status: 400 })
      }
      note = `drawer "${row?.title ?? body.blockId}" moved ${body.dir}`
    } else {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }

    await writeThemeFile(client, theme.id, SETTINGS_FILE, joinSettings(banner, doc), { actor: user.name })
    logChange(user.name, user.role, 'Home Nav — drawer menu', note)
    return NextResponse.json({ ok: true, tree: navTree(section), rows: navRows(section), note })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Operation failed' }, { status: 500 })
  }
}
