import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { pairProblem } from '@/lib/value-deals'
import { loadProducts, savePairs } from '@/lib/value-deals-shopify'

export const runtime = 'nodejs'
export const maxDuration = 60
const headers = { 'Cache-Control': 'private, no-store' }
const ROLES = ['admin', 'uploader']

/** Every single product with its pairs, stock and price (?fresh=1 reads Shopify again). */
export async function GET(request: Request) {
  const user = await requireUser(ROLES)
  if (user instanceof Response) return user
  try {
    return NextResponse.json({ products: await loadProducts(new URL(request.url).searchParams.get('fresh') === '1') }, { headers })
  } catch (e) {
    console.error('[value-deals]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Could not read the products from Shopify. Try again in a minute.' }, { status: 503, headers })
  }
}

/** { id, pairs } → saves the pair-it products of one product. Changes the live cart. */
export async function POST(request: Request) {
  const user = await requireUser(ROLES)
  if (user instanceof Response) return user
  const body = await request.json().catch(() => null) as { id?: unknown; pairs?: unknown } | null
  if (typeof body?.id !== 'string' || !Array.isArray(body.pairs) || !body.pairs.every((x): x is string => typeof x === 'string')) {
    return NextResponse.json({ error: 'Send a product and its pairs.' }, { status: 400, headers })
  }
  try {
    const byId = new Map((await loadProducts()).map(p => [p.id, p])), item = byId.get(body.id)
    const problem = pairProblem(item, body.pairs, byId)
    if (problem || !item) return NextResponse.json({ error: problem }, { status: 422, headers })
    const names = (list: readonly string[]) => list.map(id => byId.get(id)?.title ?? id).join(', ') || 'none'
    const before = names(item.pairs)
    await savePairs(item.id, body.pairs)
    await logChange(user.name, user.role, 'Value Deals Pair Updated', `${item.title}: ${before} → ${names(body.pairs)}`,
      { history: { area: 'value_deals', subjectId: item.id, subject: item.title, changes: [`Pairs with: ${before} → ${names(body.pairs)}`] } })
    return NextResponse.json({ ok: true, pairs: body.pairs }, { headers })
  } catch (e) {
    console.error('[value-deals]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Shopify did not save it. Nothing changed; try again.' }, { status: 502, headers })
  }
}
