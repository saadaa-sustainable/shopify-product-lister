import { NextResponse } from 'next/server'
import { requireUser, STAFF_ROLES } from '@/lib/auth'
import { findColour, findLink } from '@/lib/ad-links'
import { addReportTag, createShortLink, linkVisits, loadCatalogue, NotOnWebsite, resolvePage, shortLinkState } from '@/lib/ad-links-shopify'

export const runtime = 'nodejs'
export const maxDuration = 60
const ALLOWED = [...STAFF_ROLES, 'performance']
const headers = { 'Cache-Control': 'private, no-store' }

/** ?page=…&gender=…&cat=…&style=…&item=… → state and visits of one link · without gender → the page's categories, rows and colours, and the styles it leaves out (?fresh=1 reads Shopify again). No page = Risk Free Shopping. */
export async function GET(request: Request) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  const p = Object.fromEntries(new URL(request.url).searchParams)
  const page = await resolvePage(p.page)
  if (!page) return NextResponse.json({ error: 'That tab is not on the Ad links page.' }, { status: 404, headers })
  try {
    const cat = await loadCatalogue(page, p.fresh === '1')
    if (!p.gender) return NextResponse.json({ page: cat.page, opens: cat.opens, categories: cat.categories, missing: cat.missing }, { headers })
    const link = findLink(cat.categories, p, page)
    if (!link) return NextResponse.json({ error: 'That category, style or colour is not on the page.' }, { status: 404, headers })
    const [state, stats] = await Promise.all([shortLinkState(link), linkVisits(link, page)])
    return NextResponse.json({ state, stats }, { headers })
  } catch (e) {
    console.error('[ad-links]', e instanceof Error ? e.message : e)
    if (e instanceof NotOnWebsite) return NextResponse.json({ error: `${page.title} is not on the website any more. Remove its tab.` }, { status: 409, headers })
    return NextResponse.json({ error: 'Could not read the page from Shopify. Try again in a minute.' }, { status: 503, headers })
  }
}

/** { page, gender, cat, style, item } → creates that short link in Shopify. Only links the page can open are accepted. */
export async function POST(request: Request) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  const body = await request.json().catch(() => ({})) as Record<string, string>
  const page = await resolvePage(body.page)
  if (!page) return NextResponse.json({ error: 'That tab is not on the Ad links page.' }, { status: 404, headers })
  try {
    const cat = await loadCatalogue(page)
    let link = findLink(cat.categories, body, page)
    if (!link) return NextResponse.json({ error: 'That category, style or colour is not on the page.' }, { status: 404, headers })
    const state = await shortLinkState(link)
    if (state === 'ready') return NextResponse.json({ state }, { headers })
    const colour = findColour(cat.categories, body)
    if (state === 'missing' && colour) { await addReportTag(colour); link = findLink(cat.categories, body, page) ?? link }
    const made = await createShortLink(link)
    if (made.ok) return NextResponse.json({ state: 'ready' }, { headers })
    if (!made.permission) return NextResponse.json({ error: 'Shopify has not given the Lister permission to make short links yet. The full link works now.', needsPermission: true }, { status: 409, headers })
    return NextResponse.json({ error: made.error }, { status: 422, headers })
  } catch (e) {
    console.error('[ad-links]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Shopify did not answer. Try again in a minute.' }, { status: 503, headers })
  }
}
