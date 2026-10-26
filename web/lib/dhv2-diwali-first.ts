import type { DOMWindow } from 'jsdom'
import type { ReadThemeFile, SnapDiff, SnapMove, ThemeSnapshot } from './dhv2-home-snap'

/** Diwali Special first row on the Dhanteras v2 theme: snippets/dhv2-diwali-first.liquid holds the page's first
 *  category header + its first 6 cards, rendered into the HTML so shoppers see products before the engine's
 *  Storefront calls finish (the engine then replaces it). The theme shows it only while it is under 48 h old.
 *
 *  Built by running the page's OWN engine (assets/diwali-special.js) in jsdom against the live preview HTML,
 *  so ranking, grouping and card markup are whatever the page itself renders — nothing is re-implemented here.
 */
export const DIWALI_FIRST_FILE = 'snippets/dhv2-diwali-first.liquid'
const CARDS = 6
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'

/** GET with the preview cookie: preview_theme_id answers with a redirect that sets it. */
async function fetchPreview(url: string): Promise<string> {
  let cookie = ''
  let at = url
  for (let hop = 0; hop < 6; hop++) {
    const r = await fetch(at, { redirect: 'manual', headers: { 'user-agent': UA, ...(cookie && { cookie }) } })
    const set = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
    if (set) cookie = cookie ? `${cookie}; ${set}` : set
    if (r.status < 300 || r.status >= 400) return r.text()
    at = new URL(r.headers.get('location') ?? '/', at).href
  }
  throw new Error('preview page kept redirecting')
}

function handlesOf(html: string | null): string[] {
  return html ? [...html.matchAll(/data-dws-handle="([^"]+)"/g)].map(m => m[1]) : []
}

export async function buildDhv2Diwali(readFile: ReadThemeFile, themeId = process.env.DHV2_THEME_ID || '168007303414'): Promise<ThemeSnapshot> {
  const { JSDOM, VirtualConsole } = await import('jsdom')
  const page = `https://saadaa.in/collections/all?view=diwali-special&gender=women&preview_theme_id=${themeId}`
  const html = await fetchPreview(page)
  if (!html.includes('__dwsCfg')) throw new Error('Diwali Special page did not render its config')
  const src = html.match(/<script[^>]+src="([^"]*diwali-special[^"]*\.js[^"]*)"/)?.[1]
  if (!src) throw new Error('Diwali Special engine script not found on the page')

  const dom = new JSDOM(html.replace(/<script\b[^>]*\bsrc=[^>]*><\/script>/gi, ''), {
    url: 'https://saadaa.in/collections/all?view=diwali-special&gender=women', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  })
  const w = dom.window as DOMWindow & Record<string, unknown>
  try {
    // what the engine touches that jsdom lacks; layout is irrelevant here, only the rendered markup is read
    w.fetch = (u: RequestInfo | URL, o?: RequestInit) => fetch(u, o)
    w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
    w.matchMedia = (q: string) => ({ matches: /max-width/.test(q), media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) as unknown as MediaQueryList
    w.scrollTo = () => {}
    w.HTMLElement.prototype.scrollIntoView = () => {}
    for (const s of [...w.document.querySelectorAll('script:not([src])')]) if (/__dwsCfg/.test(s.textContent ?? '')) w.eval(s.textContent ?? '')
    w.eval(await (await fetch(new URL(src.replace(/&amp;/g, '&'), 'https://saadaa.in').href)).text())

    const deadline = Date.now() + 90_000
    let zone: Element | null = null
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 500))
      zone = w.document.querySelector('.dws-grid .dws-cat:not([data-pre-row])')
      if (zone && zone.querySelectorAll('[data-dws-handle]').length >= CARDS) break
    }
    if (!zone) throw new Error('the engine rendered no category within 90 s')

    // the same trim build_diwali_first.js makes: first CARDS cards, no in-grid inserts, real <img src>, first 3 eager
    const out = zone.cloneNode(true) as Element
    const cards = [...out.querySelectorAll('[data-dws-handle]')].filter(c => !c.parentElement?.closest('[data-dws-handle]'))
    cards.slice(CARDS).forEach(c => c.remove())
    out.querySelectorAll('.dws-break, [class*="insert"], .sc-row, .dws-static-strip').forEach(e => e.remove())
    out.querySelectorAll('img').forEach((im, i) => {
      const s = im.getAttribute('data-src'); if (s && !im.getAttribute('src')) im.setAttribute('src', s)
      im.setAttribute('loading', i < 3 ? 'eager' : 'lazy'); im.setAttribute('decoding', 'async')
    })
    out.setAttribute('data-pre-row', '1'); out.setAttribute('data-ssr', '1'); out.removeAttribute('id')
    const kept = cards.slice(0, CARDS)
    if (kept.length < CARDS) throw new Error(`only ${kept.length} cards rendered; refusing to publish a short row`)

    const ts = Math.floor(Date.now() / 1000)
    const body = `{%- comment -%} GENERATED by Product Lister nightly (Dhanteras page snapshots) at ${new Date().toISOString()} — first category + ${CARDS} cards for the Diwali Special page (WOMEN). Shown only while under 48 h old; the engine replaces it. {%- endcomment -%}\n`
      + `{%- assign dwf_age = "now" | date: "%s" | minus: ${ts} -%}{%- if dwf_age < 172800 -%}${out.outerHTML}{%- endif -%}\n`

    // What changed: the 6 cards against the snippet now on the theme
    const before = handlesOf(await readFile(DIWALI_FIRST_FILE))
    const after = kept.map(c => c.getAttribute('data-dws-handle') ?? '')
    const moves: SnapMove[] = after.flatMap((h, i) => {
      const from = before.indexOf(h)
      if (from === -1 || from === i) return []
      const c = kept[i]
      return [{ id: h, img: c.querySelector('img')?.getAttribute('src') ?? '', colour: '', style: c.querySelector('.dws-ptype')?.textContent?.trim() ?? h, from: from + 1, to: i + 1 }]
    })
    const title = out.querySelector('.dws-cat-title, h2, h3')?.textContent?.trim() ?? 'First category'
    const added = after.filter(h => !before.includes(h)), removed = before.filter(h => !after.includes(h))
    const diff: SnapDiff = {
      page: { title: 'Diwali Special · first row (Dhanteras)' }, unit: 'card', beforeCount: before.length, afterCount: after.length, added, removed,
      genders: [{ gender: `Women · ${title}`, count: after.length, reordered: moves.length > 0, moves,
        subline: moves.length || added.length || removed.length ? `${title}: ${after.length} cards, ${moves.length} moved, ${added.length} new` : `Same ${after.length} cards in the same order.` }],
    }
    return { files: { [DIWALI_FIRST_FILE]: body }, counts: { 'diwali first row': after.length }, diff }
  } finally {
    w.close()
  }
}
