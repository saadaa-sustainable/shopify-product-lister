import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { loadGiftCards } from '@/lib/giftcards'
import { programInput } from '@/lib/giftcards-format'
import { getProgram, listerDbEnabled, upsertProgram, type GiftCardProgram } from '@/lib/lister-db'

export const runtime = 'nodejs'
export const maxDuration = 60
export const dynamic = 'force-dynamic'

/** Gift cards page data (lib/giftcards): every store gift card + the Saadaa Sagun orders; admins.
 *  POST creates a gift card program, PATCH edits one (by slug; the slug never changes) — Lister DB
 *  only, nothing is written to Shopify. Switching a program to 'live' needs { confirm: true }. */
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    return NextResponse.json(await loadGiftCards(clientFromEnv()))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

const SHOWN: (keyof GiftCardProgram)[] = ['name', 'status', 'card_value', 'validity_days', 'trigger_type', 'min_order_value', 'trigger_product_gids', 'send_after', 'combine_with_offers', 'notify_customer', 'note_prefix', 'design']
const pick = (p: Partial<GiftCardProgram> | null) => (p ? Object.fromEntries(SHOWN.map(k => [k, p[k]])) : null)

async function save(req: NextRequest, create: boolean) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!listerDbEnabled()) return NextResponse.json({ error: 'The Lister database is not configured' }, { status: 503 })
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  const v = programInput(body)
  if ('error' in v) return NextResponse.json({ error: v.error }, { status: 400 })
  const p = v.value

  const before = await getProgram(p.slug)
  if (create && before) return NextResponse.json({ error: `A program with the slug "${p.slug}" already exists` }, { status: 409 })
  if (!create && !before) return NextResponse.json({ error: `No program "${p.slug}"` }, { status: 404 })
  if (p.status === 'live' && before?.status !== 'live' && body.confirm !== true)
    return NextResponse.json({ error: 'Going live needs confirming' }, { status: 400 })

  const saved = await upsertProgram(p)
  if (!saved) return NextResponse.json({ error: 'Could not save the program (database error)' }, { status: 500 })
  const changed = before ? SHOWN.filter(k => JSON.stringify(before[k]) !== JSON.stringify(saved[k])) : []
  await logChange(user.name, user.role, create ? 'Gift card program created' : 'Gift card program updated',
    `"${p.slug}" ${p.name} — ${create ? `₹${p.card_value}, ${p.status}` : changed.length ? `changed ${changed.join(', ')}` : 'no changes'}`,
    { entryType: create ? 'New Addition' : 'Change', db: { before: pick(before), after: pick(saved) } })
  return NextResponse.json({ program: saved })
}

export const POST = (req: NextRequest) => save(req, true)
export const PATCH = (req: NextRequest) => save(req, false)
