import { NextResponse } from 'next/server'
import { requireUser, STAFF_ROLES } from '@/lib/auth'
import { addPage, checkCollection, listPages, NotOnWebsite, removePage, savedPages } from '@/lib/ad-links-shopify'

export const runtime = 'nodejs'
export const maxDuration = 60
const ALLOWED = [...STAFF_ROLES, 'performance']
const headers = { 'Cache-Control': 'private, no-store' }
const HANDLE = /^[a-z0-9][a-z0-9-]{0,199}$/

/** The tabs: built-in and saved · ?check=<handle> → what that collection would show as a tab (saves nothing). */
export async function GET(request: Request) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  const check = new URL(request.url).searchParams.get('check')
  try {
    if (check !== null) {
      if (!HANDLE.test(check)) return NextResponse.json({ error: 'That is not a collection address.' }, { status: 400, headers })
      return NextResponse.json({ check: await checkCollection(check) }, { headers })
    }
    return NextResponse.json(await listPages(), { headers })
  } catch (e) {
    console.error('[ad-links pages]', e instanceof Error ? e.message : e)
    if (e instanceof NotOnWebsite) return NextResponse.json({ error: `${e.message} It must be on the website to be a tab.` }, { status: 404, headers })
    return NextResponse.json({ error: 'Could not read the collection from Shopify. Try again in a minute.' }, { status: 503, headers })
  }
}

/** { handle } → adds that collection as a tab. It is checked again first. */
export async function POST(request: Request) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  const body = await request.json().catch(() => ({})) as { handle?: string }
  if (!body.handle || !HANDLE.test(body.handle)) return NextResponse.json({ error: 'That is not a collection address.' }, { status: 400, headers })
  try {
    const page = await addPage(body.handle, user.email)
    return NextResponse.json({ page }, { headers })
  } catch (e) {
    const error = e instanceof Error ? e.message : 'The tab was not saved.'
    console.error('[ad-links pages]', error)
    return NextResponse.json({ error }, { status: e instanceof NotOnWebsite ? 404 : 422, headers })
  }
}

/** ?handle= → takes a saved tab off the page. Built-in tabs cannot be removed. Links already made keep working. */
export async function DELETE(request: Request) {
  const user = await requireUser(ALLOWED)
  if (user instanceof Response) return user
  const handle = new URL(request.url).searchParams.get('handle') ?? ''
  if (!HANDLE.test(handle)) return NextResponse.json({ error: 'That is not a collection address.' }, { status: 400, headers })
  const saved = await savedPages()
  if (!saved.pages.some(p => p.id === handle)) return NextResponse.json({ error: 'Only a tab you added can be removed.' }, { status: 400, headers })
  try {
    await removePage(handle, user.email)
    return NextResponse.json({ removed: handle }, { headers })
  } catch (e) {
    console.error('[ad-links pages]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'The tab was not removed. Try again.' }, { status: 422, headers })
  }
}
