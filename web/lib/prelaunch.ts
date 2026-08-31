/** Shared pre-launch helpers — the style code is the unit a launch is run and undone in. */

/** SD/SM/SU + 2-5 chars, e.g. SDCMS, SMCHS. The one tag that identifies a style across colours. */
export const STYLE_TAG = /^S[DMU][A-Za-z0-9]{2,5}$/i

export const NO_TAG = 'No style tag'

export function styleTagOf(tags: string[]): string | null {
  return tags.find(t => STYLE_TAG.test(t))?.toUpperCase() ?? null
}

/** Groups products by style code, alphabetical, with the untagged bucket pinned last. */
export function groupByTag<T extends { styleTag: string | null }>(list: T[]): { tag: string; products: T[] }[] {
  const m = new Map<string, T[]>()
  for (const p of list) {
    const k = p.styleTag ?? NO_TAG
    const arr = m.get(k)
    if (arr) arr.push(p)
    else m.set(k, [p])
  }
  return [...m.entries()]
    .map(([tag, products]) => ({ tag, products }))
    .sort((a, b) => (a.tag === NO_TAG ? 1 : b.tag === NO_TAG ? -1 : a.tag.localeCompare(b.tag)))
}
