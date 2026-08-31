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
