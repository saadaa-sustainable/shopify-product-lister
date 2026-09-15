/**
 * What a drawer row actually points at.
 *
 * The menu mixes `shopify://collections/x`, `shopify://pages/x`, plain handles and full
 * https urls. Treating every non-http value as a collection handle flagged every page link
 * in the drawer as dead, which was wrong for all seven of them.
 */
export type NavTargetKind = 'collection' | 'page' | 'external' | 'none'

export interface NavTarget {
  kind: NavTargetKind
  /** Handle for collection and page targets; the url itself for external. */
  handle: string
}

export function parseNavUrl(url: string): NavTarget {
  const v = (url ?? '').trim()
  if (!v) return { kind: 'none', handle: '' }

  let m = /^shopify:\/\/collections\/([^/?#]+)/.exec(v)
  if (m) return { kind: 'collection', handle: decodeURIComponent(m[1]) }

  m = /^shopify:\/\/pages\/([^/?#]+)/.exec(v)
  if (m) return { kind: 'page', handle: decodeURIComponent(m[1]) }

  // Any other shopify:// target (products, blogs, policies) is left alone: the editor has
  // no business calling something dead when it cannot check it.
  if (/^shopify:\/\//.test(v)) return { kind: 'external', handle: v }

  if (/^https?:\/\//.test(v)) {
    const c = /\/collections\/([^/?#]+)/.exec(v)
    if (c) return { kind: 'collection', handle: decodeURIComponent(c[1]) }
    const p = /\/pages\/([^/?#]+)/.exec(v)
    if (p) return { kind: 'page', handle: decodeURIComponent(p[1]) }
    return { kind: 'external', handle: v }
  }

  if (v.startsWith('/')) {
    const c = /^\/collections\/([^/?#]+)/.exec(v)
    if (c) return { kind: 'collection', handle: decodeURIComponent(c[1]) }
    const p = /^\/pages\/([^/?#]+)/.exec(v)
    if (p) return { kind: 'page', handle: decodeURIComponent(p[1]) }
    return { kind: 'external', handle: v }
  }

  // A bare word typed into the collection picker.
  return { kind: 'collection', handle: v }
}

/** The handle the collection picker should show, or '' when the row points elsewhere. */
export const collectionHandleOf = (url: string): string => {
  const t = parseNavUrl(url)
  return t.kind === 'collection' ? t.handle : ''
}

export interface AccordionLink { label: string; href: string }

/** The links inside a text accordion's HTML, so the row can say what it contains. */
export function accordionLinks(html: string): AccordionLink[] {
  const out: AccordionLink[] = []
  const re = /<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html ?? '')) !== null) {
    const label = m[2].replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
    out.push({ label: label || m[1], href: m[1] })
  }
  return out
}
