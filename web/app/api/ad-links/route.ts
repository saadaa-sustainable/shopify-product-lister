import { NextResponse } from 'next/server'
import { requireUser, STAFF_ROLES } from '@/lib/auth'
import { findColour, findLink } from '@/lib/ad-links'
import { addReportTag, createShortLink, linkVisits, loadCatalogue, shortLinkState } from '@/lib/ad-links-shopify'

export const runtime = 'nodejs'
export const maxDuration = 60
const ALLOWED = [...STAFF_ROLES, 'performance']
const headers = { 'Cache-Control': 'private, no-store' }

/** ?gender=…&cat=…&style=…&item=… → state and visits of one link · without gender → the categories, rows and colours to pick from, and the styles the page leaves out (?fresh=1 reads Shopify again). */
export async function GET(request: Request) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  const p = Object.fromEntries(new URL(request.url).searchParams)
  try {
    const { categories, missing } = await loadCatalogue(p.fresh === '1')
    if (!p.gender) return NextResponse.json({ categories, missing }, { headers })
    const link = findLink(categories, p)
    if (!link) return NextResponse.json({ error: 'That category, style or colour is not on the page.' }, { status: 404, headers })
    const [state, stats] = await Promise.all([shortLinkState(link), linkVisits(link)])
    return NextResponse.json({ state, stats }, { headers })
  } catch (e) {
    console.error('[ad-links]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Could not read the page from Shopify. Try again in a minute.' }, { status: 503, headers })
  }
}

/** { gender, cat, style, item } → creates that short link in Shopify. Only links the page can open are accepted. */
export async function POST(request: Request) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  const body = await request.json().catch(() => ({})) as Record<string, string>
  try {
    const { categories } = await loadCatalogue()
    let link = findLink(categories, body)
    if (!link) return NextResponse.json({ error: 'That category, style or colour is not on the page.' }, { status: 404, headers })
    const state = await shortLinkState(link)
    if (state === 'ready') return NextResponse.json({ state }, { headers })
    const colour = findColour(categories, body)
    if (state === 'missing' && colour) { await addReportTag(colour); link = findLink(categories, body) ?? link }
    const made = await createShortLink(link)
    if (made.ok) return NextResponse.json({ state: 'ready' }, { headers })
    if (!made.permission) return NextResponse.json({ error: 'Shopify has not given the Lister permission to make short links yet. The full link works now.', needsPermission: true }, { status: 409, headers })
    return NextResponse.json({ error: made.error }, { status: 422, headers })
  } catch (e) {
    console.error('[ad-links]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Shopify did not answer. Try again in a minute.' }, { status: 503, headers })
  }
}
