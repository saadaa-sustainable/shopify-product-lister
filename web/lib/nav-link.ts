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

/** Turns the entities the theme stores back into the text a person typed. */
const decode = (v: string) => v
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')

/** The links inside a text accordion's HTML, so they can be listed and edited as rows. */
export function accordionLinks(html: string): AccordionLink[] {
  const out: AccordionLink[] = []
  const re = /<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html ?? '')) !== null) {
    const href = decode(m[1])
    const label = decode(m[2].replace(/<[^>]*>/g, '')).trim()
    out.push({ label: label || href, href })
  }
  return out
}

const esc = (v: string) => v
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Writes the links back into the shape the theme already uses: one paragraph of anchors
 * separated by line breaks. Keeping the existing markup means a round trip through the editor
 * never reformats a block nobody asked it to touch.
 */
export function linksToHtml(links: AccordionLink[]): string {
  const clean = links.filter(l => l.label.trim() || l.href.trim())
  if (!clean.length) return ''
  const body = clean
    .map(l => `<a href="${esc(l.href.trim())}" title="${esc(l.label.trim())}">${esc(l.label.trim())}</a>`)
    .join('<br/>')
  return `<p>${body}</p>`
}
