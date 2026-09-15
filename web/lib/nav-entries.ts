/**
 * The storefront drawer menu.
 *
 * It is the block-driven `mobile-app-nav` section in config/settings_data.json — NOT
 * snippets/header-sidebar.liquid, which header.liquid renders but the storefront does not show
 * (the live HTML carries mobile-app-nav's items and none of header-sidebar's).
 *
 * block_order is flat; the tree is implied by position. A `category_parent` opens a top-level
 * accordion (SHOP WOMEN / SHOP MEN / FLOWY COLLECTION), a `category_sub` opens a dropdown inside
 * it (All Tops / All Bottoms / …), and every `category_item` after one belongs to it.
 *
 * A launch entry is held as a DRAFT in a shop metafield until it has been reviewed and given an
 * image; publishing writes the real category_item block. Nothing half-finished ever exists in the
 * theme, so there is no hidden state for the storefront to trip over.
 */

export const NAV_SECTION = 'mobile-app-nav'
export const SETTINGS_FILE = 'config/settings_data.json'
export const NAV_NAMESPACE = 'custom'
export const NAV_KEY = 'nav_entries'

export const BADGE_BG = '#06c167'
export const BADGE_FG = '#ffffff'

export interface NavNode {
  /** category_sub block id — the address a draft targets. */
  id: string
  parent: string
  label: string
  /** "SHOP MEN › All Tops" */
  path: string
  items: { id: string; title: string; url: string; badge: string; hasImage: boolean; imageRef: string }[]
}

export interface NavDraft {
  id: string
  code?: string
  title: string
  /** Collection handle; turned into shopify://collections/<handle> on publish. */
  handle: string
  /** Preview url for the Lister. */
  imageUrl: string
  /** shopify://shop_images/<filename> — what the block's image_picker stores. */
  imageRef: string
  badge: string
  /** category_sub block id this will be inserted into. */
  target: string
  publishedBlockId?: string
  createdBy?: string
  createdAt?: string
}

interface RawBlock { type?: string; settings?: Record<string, unknown> }
export interface NavSection { blocks: Record<string, RawBlock>; block_order: string[] }
export interface SettingsDoc { current: { sections: Record<string, NavSection> } }

/** config/settings_data.json ships with a leading banner comment that JSON.parse rejects. */
export function splitSettings(raw: string): { banner: string; doc: SettingsDoc } {
  const m = /^\s*\/\*[\s\S]*?\*\/\s*/.exec(raw)
  const banner = m ? m[0] : ''
  return { banner, doc: JSON.parse(raw.slice(banner.length)) as SettingsDoc }
}

export const joinSettings = (banner: string, doc: SettingsDoc) =>
  banner + JSON.stringify(doc, null, 2) + '\n'

export const navSection = (doc: SettingsDoc): NavSection | undefined => doc.current?.sections?.[NAV_SECTION]

/** Walks block_order into the parent › sub › items tree the drawer renders. */
export function navTree(section: NavSection): NavNode[] {
  const out: NavNode[] = []
  let parent = ''
  let node: NavNode | null = null
  for (const id of section.block_order ?? []) {
    const b = section.blocks?.[id]
    if (!b) continue
    const title = String(b.settings?.title ?? '')
    if (b.type === 'category_parent') {
      parent = title
      node = null
    } else if (b.type === 'category_sub') {
      node = { id, parent, label: title, path: `${parent} › ${title}`, items: [] }
      out.push(node)
    } else if (b.type === 'category_item' && node) {
      node.items.push({
        id,
        title,
        url: String(b.settings?.url ?? ''),
        badge: String(b.settings?.badge_text ?? ''),
        hasImage: String(b.settings?.image ?? '') !== '',
        imageRef: String(b.settings?.image ?? ''),
      })
    }
  }
  return out
}

/** Best group for a launch code, from the gender and part its products are tagged with. */
export function suggestTarget(tree: NavNode[], gender: 'women' | 'men', part: 'top' | 'bottom'): string | null {
  const wantParent = gender === 'men' ? 'SHOP MEN' : 'SHOP WOMEN'
  const wantLabel = part === 'bottom' ? 'all bottoms' : 'all tops'
  const hit = tree.find(n => n.parent.toUpperCase() === wantParent && n.label.toLowerCase() === wantLabel)
  return hit?.id ?? null
}

export const collectionUrl = (handle: string) => `shopify://collections/${handle}`

/** shopify://shop_images/<name> -> the store's public CDN url (prefix verified from live nav markup). */
const FILES_CDN = 'https://cdn.shopify.com/s/files/1/0450/3476/6485/files/'
export function shopImageUrl(ref: string): string {
  const m = /^shopify:\/\/shop_images\/(.+)$/.exec(ref.trim())
  return m ? FILES_CDN + encodeURIComponent(m[1]) : ''
}


export function itemBlock(draft: NavDraft) {
  return {
    type: 'category_item',
    settings: {
      title: draft.title,
      url: collectionUrl(draft.handle),
      image: draft.imageRef,
      badge_text: draft.badge,
      badge_bg: BADGE_BG,
      badge_text_color: BADGE_FG,
    },
  }
}

/**
 * Inserts the item at the TOP of its group — new arrivals lead every existing group — and returns
 * the new block id. Position in block_order is the only thing that binds an item to its group.
 */
export function insertItem(section: NavSection, draft: NavDraft): string {
  const at = section.block_order.indexOf(draft.target)
  if (at === -1) throw new Error('That nav group no longer exists')
  const id = `category_item_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`
  section.blocks[id] = itemBlock(draft)
  section.block_order.splice(at + 1, 0, id)
  return id
}

/** Patches one live category_item's settings. Only the keys given change. */
export function updateItem(
  section: NavSection,
  blockId: string,
  patch: { title?: string; handle?: string; badge?: string; imageRef?: string },
): boolean {
  const b = section.blocks[blockId]
  if (!b || b.type !== 'category_item') return false
  b.settings = b.settings ?? {}
  if (patch.title !== undefined) b.settings.title = patch.title
  if (patch.handle !== undefined) b.settings.url = collectionUrl(patch.handle)
  if (patch.badge !== undefined) b.settings.badge_text = patch.badge
  if (patch.imageRef !== undefined && patch.imageRef !== '') b.settings.image = patch.imageRef
  return true
}

/**
 * Patches any block's settings, whatever its kind. `updateItem` only ever touched
 * category_item, which left parents, subs, links and text accordions uneditable — a quarter
 * of the live drawer — with no way to rename them short of editing the theme by hand.
 */
export function updateBlock(
  section: NavSection,
  blockId: string,
  patch: { title?: string; url?: string; badge?: string; imageRef?: string; content?: string
    openByDefault?: boolean; disabled?: boolean; badgeBg?: string; badgeFg?: string },
): boolean {
  const b = section.blocks[blockId] as RawBlock & { disabled?: boolean }
  if (!b) return false
  // Shopify's own "hide block" flag. Keeping it out of the file when false matches what the
  // theme editor writes.
  if (patch.disabled !== undefined) {
    if (patch.disabled) b.disabled = true
    else delete b.disabled
  }
  const kind = kindOf(b.type)
  if (!kind) return false
  const st = (b.settings ?? {}) as Record<string, unknown>
  b.settings = st

  if (patch.title !== undefined) st.title = patch.title
  if (patch.content !== undefined && kind === 'text_accordion') st.content = patch.content
  if (patch.openByDefault !== undefined) st.open_by_default = patch.openByDefault

  if (patch.url !== undefined && kind !== 'category_parent' && kind !== 'text_accordion') {
    const v = patch.url.trim()
    st.url = v === '' ? '' : /^(https?:|shopify:)/.test(v) ? v : collectionUrl(v)
  }
  if (patch.badge !== undefined && kind !== 'category_parent' && kind !== 'text_accordion') {
    st.badge_text = patch.badge
    st.badge_bg = st.badge_bg ?? BADGE_BG
    st.badge_text_color = st.badge_text_color ?? BADGE_FG
  }
  if (patch.badgeBg !== undefined) st.badge_bg = patch.badgeBg
  if (patch.badgeFg !== undefined) st.badge_text_color = patch.badgeFg
  // secondary_link is the deliberately image-less top-level row.
  if (patch.imageRef !== undefined && kind !== 'secondary_link' && kind !== 'category_parent' && kind !== 'text_accordion') {
    st.image = patch.imageRef
  }
  return true
}

export function removeItem(section: NavSection, blockId: string): boolean {
  const at = section.block_order.indexOf(blockId)
  if (at === -1) return false
  section.block_order.splice(at, 1)
  delete section.blocks[blockId]
  return true
}

export const isReady = (d: NavDraft) =>
  d.title.trim() !== '' && d.handle.trim() !== '' && d.imageRef.trim() !== '' && d.target.trim() !== ''

export function parseDrafts(raw: string | null | undefined): NavDraft[] {
  if (!raw) return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap(v => {
    const d = v as Partial<NavDraft>
    if (typeof d.id !== 'string') return []
    return [{
      id: d.id,
      code: d.code ? String(d.code) : undefined,
      title: String(d.title ?? ''),
      handle: String(d.handle ?? ''),
      imageUrl: String(d.imageUrl ?? ''),
      imageRef: String(d.imageRef ?? ''),
      badge: String(d.badge ?? ''),
      target: String(d.target ?? ''),
      publishedBlockId: d.publishedBlockId ? String(d.publishedBlockId) : undefined,
      createdBy: d.createdBy ? String(d.createdBy) : undefined,
      createdAt: d.createdAt ? String(d.createdAt) : undefined,
    }]
  })
}

export function upsertDraft(drafts: NavDraft[], draft: NavDraft): NavDraft[] {
  const i = drafts.findIndex(d => d.id === draft.id)
  if (i === -1) return [...drafts, draft]
  const next = drafts.slice()
  next[i] = draft
  return next
}

export const removeDraft = (drafts: NavDraft[], id: string) => drafts.filter(d => d.id !== id)

/** The drawer group already says the gender, so the label drops it — like every sibling item. */
export const labelFromCollection = (title: string) =>
  title.replace(/^\s*(women'?s?|men'?s?|unisex)\s+/i, '').trim()

// ── Full block model ─────────────────────────────────────────────────────────
//
// Ownership below is taken from sections/mobile-app-nav.liquid, which decides
// the tree purely from block order and what each type closes:
//
//   category_parent      closes sub + parent, opens a new top-level accordion
//   category_sub         closes sub only  -> a <details> inside the open parent
//   category_item        closes nothing   -> a row inside the open sub
//   category_direct_link closes sub only  -> a row INSIDE the open parent
//   secondary_link       closes sub + parent -> a row OUTSIDE every parent
//   text_accordion       same as secondary_link, with HTML content
//
// So a block "owns" the run that follows it until something that closes it, and
// moving a block has to carry that whole run or the menu silently regroups.

export type NavKind =
  | 'category_parent' | 'category_sub' | 'category_item'
  | 'category_direct_link' | 'secondary_link' | 'text_accordion'

/** Types that end the open parent accordion. */
const CLOSES_PARENT: NavKind[] = ['category_parent', 'secondary_link', 'text_accordion']
/** Types that end the open sub accordion. */
const CLOSES_SUB: NavKind[] = [...CLOSES_PARENT, 'category_sub', 'category_direct_link']

export interface NavRow {
  id: string
  kind: NavKind
  title: string
  /** 0 = top level, 1 = inside a parent, 2 = inside a sub. */
  depth: 0 | 1 | 2
  index: number
  /** Blocks this one owns, itself included. 1 for a leaf. */
  span: number
  url: string
  badge: string
  imageRef: string
  content: string
  /** Turned off in the theme editor — present in the file, not rendered by the storefront. */
  disabled: boolean
  /** The badge's own colours; the drawer paints each badge from these, not from one brand green. */
  badgeBg: string
  badgeFg: string
  openByDefault: boolean
}

const ALL_KINDS: NavKind[] = [
  'category_parent', 'category_sub', 'category_item',
  'category_direct_link', 'secondary_link', 'text_accordion',
]
const kindOf = (t: unknown): NavKind | null => {
  const k = String(t ?? '') as NavKind
  return ALL_KINDS.includes(k) ? k : null
}

/** How many blocks starting at `from` belong to the block at `from`. */
export function spanAt(section: NavSection, from: number): number {
  const order = section.block_order ?? []
  const self = kindOf(section.blocks?.[order[from]]?.type)
  if (!self) return 1
  if (self !== 'category_parent' && self !== 'category_sub') return 1

  let i = from + 1
  for (; i < order.length; i++) {
    const k = kindOf(section.blocks?.[order[i]]?.type)
    if (!k) continue
    if (self === 'category_parent' && CLOSES_PARENT.includes(k)) break
    if (self === 'category_sub' && CLOSES_SUB.includes(k)) break
  }
  return i - from
}

/** Every block in order, with its depth and how much of the order it owns. */
export function navRows(section: NavSection): NavRow[] {
  const order = section.block_order ?? []
  const out: NavRow[] = []
  let inSub = false

  order.forEach((id, index) => {
    const b = section.blocks?.[id]
    const kind = kindOf(b?.type)
    if (!kind) return
    const st = (b?.settings ?? {}) as Record<string, unknown>

    if (CLOSES_SUB.includes(kind)) inSub = kind === 'category_sub'

    const depth: 0 | 1 | 2 =
      CLOSES_PARENT.includes(kind) ? 0
      : kind === 'category_item' ? (inSub ? 2 : 1)
      : 1

    out.push({
      id, kind, index, depth,
      title: String(st.title ?? ''),
      span: spanAt(section, index),
      url: String(st.url ?? ''),
      badge: String(st.badge_text ?? ''),
      imageRef: String(st.image ?? ''),
      content: String(st.content ?? ''),
      openByDefault: st.open_by_default === true,
      disabled: (b as { disabled?: boolean })?.disabled === true,
      badgeBg: String(st.badge_bg ?? BADGE_BG),
      badgeFg: String(st.badge_text_color ?? BADGE_FG),
    })
  })
  return out
}

export interface NewBlock {
  kind: NavKind
  title: string
  /** Collection handle, or a full / shopify:// url. Unused for parents. */
  url?: string
  imageRef?: string
  badge?: string
  badgeBg?: string
  badgeFg?: string
  content?: string
  openByDefault?: boolean
}

/** A handle becomes a collection url; anything already a url is left alone. */
export const toUrl = (v: string) =>
  /^(https?:|shopify:|\/)/.test(v.trim()) ? v.trim() : collectionUrl(v.trim())

export function blockFor(b: NewBlock): RawBlock {
  const settings: Record<string, unknown> = { title: b.title }
  switch (b.kind) {
    case 'category_parent':
      settings.open_by_default = b.openByDefault === true
      break
    case 'category_sub':
      // The live menu has subs with and without an image ("All Dresses" has
      // none), so a sub with no image is valid, not half-finished.
      if (b.imageRef) settings.image = b.imageRef
      break
    case 'text_accordion':
      settings.content = b.content ?? ''
      break
    default:
      settings.url = toUrl(b.url ?? '')
      // secondary_link is the deliberately image-less top-level row.
      if (b.kind !== 'secondary_link' && b.imageRef) settings.image = b.imageRef
      settings.badge_text = b.badge ?? ''
      settings.badge_bg = b.badgeBg ?? BADGE_BG
      settings.badge_text_color = b.badgeFg ?? BADGE_FG
  }
  return { type: b.kind, settings }
}

const newBlockId = (kind: NavKind) =>
  `${kind}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`

/** Inserts a block at an absolute position in block_order and returns its id. */
export function insertBlockAt(section: NavSection, b: NewBlock, at: number): string {
  const id = newBlockId(b.kind)
  section.blocks[id] = blockFor(b)
  section.block_order.splice(Math.max(0, Math.min(at, section.block_order.length)), 0, id)
  return id
}

/**
 * Appends as the last child of `parentId`, or at the end of the menu when no
 * parent is given - which is where a new top-level row belongs.
 */
export function appendBlock(section: NavSection, b: NewBlock, parentId?: string): string {
  if (!parentId) return insertBlockAt(section, b, section.block_order.length)
  const at = section.block_order.indexOf(parentId)
  if (at === -1) throw new Error('That nav group no longer exists')
  return insertBlockAt(section, b, at + spanAt(section, at))
}

/** Removes a block and everything it owns. Returns the ids removed. */
export function removeBlockTree(section: NavSection, blockId: string): string[] {
  const at = section.block_order.indexOf(blockId)
  if (at === -1) return []
  const gone = section.block_order.splice(at, spanAt(section, at))
  for (const id of gone) delete section.blocks[id]
  return gone
}

/**
 * Moves a block one place up or down among its siblings, carrying everything it
 * owns. A sibling is the nearest block at the same depth; anything shallower is
 * a boundary, so a row cannot silently escape its group.
 */
export function moveBlock(section: NavSection, blockId: string, dir: 'up' | 'down'): boolean {
  const rows = navRows(section)
  const meAt = rows.findIndex(r => r.id === blockId)
  if (meAt === -1) return false
  const me = rows[meAt]

  const step = dir === 'up' ? -1 : 1
  let sibling: NavRow | undefined
  for (let i = meAt + step; i >= 0 && i < rows.length; i += step) {
    if (rows[i].depth < me.depth) break
    if (rows[i].depth === me.depth) { sibling = rows[i]; break }
  }
  if (!sibling) return false

  const order = section.block_order
  const mine = order.slice(me.index, me.index + me.span)
  const theirs = order.slice(sibling.index, sibling.index + sibling.span)
  const startAt = Math.min(me.index, sibling.index)
  const swapped = dir === 'up' ? [...mine, ...theirs] : [...theirs, ...mine]
  order.splice(startAt, mine.length + theirs.length, ...swapped)
  return true
}

/**
 * Lifts `span` blocks starting at `from` and drops them so they land at `to`,
 * where `to` is an index in the ORIGINAL array. Pure, so the browser can build
 * the order a drag produces and the server can apply the very same array.
 */
export function moveSpanInOrder(order: string[], from: number, span: number, to: number): string[] {
  if (from < 0 || span < 1 || from + span > order.length) return order.slice()
  if (to >= from && to < from + span) return order.slice()   // dropped on itself
  const moved = order.slice(from, from + span)
  const rest = [...order.slice(0, from), ...order.slice(from + span)]
  // Removing the run shifts everything after it left by `span`.
  const at = to > from ? to - span : to
  rest.splice(Math.max(0, Math.min(at, rest.length)), 0, ...moved)
  return rest
}

/**
 * Replaces block_order wholesale. Refuses anything that is not a permutation of
 * the ids already present — a dropped or invented id would orphan blocks or
 * point the section at nothing, and the theme would render a broken menu.
 */
export function applyOrder(section: NavSection, order: string[]): boolean {
  const now = section.block_order ?? []
  if (order.length !== now.length) return false
  const a = [...now].sort()
  const b = [...order].sort()
  if (a.some((id, i) => id !== b[i])) return false
  section.block_order = order.slice()
  return true
}
