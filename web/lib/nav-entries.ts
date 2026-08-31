/**
 * Lister-managed entries in the storefront drawer nav.
 *
 * The drawer is ~900 lines of hardcoded <li>. Rather than migrate all of it, each group's list
 * renders `snippets/nav-managed-entries.liquid` first, which loops this shop metafield. An entry
 * is created HIDDEN and without an image, so a launch can be queued into the nav and stay
 * invisible until someone reviews the wording and attaches an avatar.
 */

export const NAV_NAMESPACE = 'custom'
export const NAV_KEY = 'nav_entries'

export const NAV_GROUPS = [
  { id: 'women-all-tops', label: 'Shop Women › All Tops', gender: 'women', part: 'top' },
  { id: 'women-all-bottoms', label: 'Shop Women › All Bottoms', gender: 'women', part: 'bottom' },
  { id: 'women-airy-linen', label: 'Shop Women › Airy Linen', gender: 'women', part: null },
  { id: 'men', label: 'Shop Men', gender: 'men', part: null },
] as const

export type NavGroupId = (typeof NAV_GROUPS)[number]['id']

export interface NavEntry {
  id: string
  group: NavGroupId
  label: string
  handle: string
  image: string
  badge: string
  hidden: boolean
  /** Style code this entry was queued for, when it came from a launch. */
  code?: string
  createdBy?: string
  createdAt?: string
}

export const isGroup = (g: string): g is NavGroupId => NAV_GROUPS.some(x => x.id === g)

/** Where a launch code's nav entry belongs, from the same gender/part its products are tagged. */
export function groupFor(gender: 'women' | 'men', part: 'top' | 'bottom'): NavGroupId {
  if (gender === 'men') return 'men'
  return part === 'bottom' ? 'women-all-bottoms' : 'women-all-tops'
}

/** An entry only reaches the storefront once it is unhidden AND has an avatar. */
export const isLive = (e: NavEntry) => !e.hidden && e.image.trim() !== ''

export function parseEntries(raw: string | null | undefined): NavEntry[] {
  if (!raw) return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap(v => {
    const e = v as Partial<NavEntry>
    if (typeof e.id !== 'string' || !isGroup(String(e.group))) return []
    return [{
      id: e.id,
      group: e.group as NavGroupId,
      label: String(e.label ?? ''),
      handle: String(e.handle ?? ''),
      image: String(e.image ?? ''),
      badge: String(e.badge ?? ''),
      hidden: e.hidden !== false,
      code: e.code ? String(e.code) : undefined,
      createdBy: e.createdBy ? String(e.createdBy) : undefined,
      createdAt: e.createdAt ? String(e.createdAt) : undefined,
    }]
  })
}

export function upsertEntry(entries: NavEntry[], entry: NavEntry): NavEntry[] {
  const i = entries.findIndex(e => e.id === entry.id)
  if (i === -1) return [...entries, entry]
  const next = entries.slice()
  next[i] = entry
  return next
}

export const removeEntry = (entries: NavEntry[], id: string) => entries.filter(e => e.id !== id)

/** Storefront title for a per-code collection: drop the gender so the drawer reads like its siblings. */
export function labelFromCollection(title: string): string {
  return title.replace(/^\s*(women'?s?|men'?s?|unisex)\s+/i, '').trim()
}
