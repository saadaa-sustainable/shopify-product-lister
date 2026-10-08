import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { BATCH_CAP, LIFETIME_SLUG, sendInput } from '@/lib/giftcards-format'
import { countGrants, getProgram, listerDbEnabled } from '@/lib/lister-db'
import { sendLifetimeCards } from '@/lib/lifetime-gift-cards'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/** Sends ₹500 "₹5,000+ customers" gift cards (lib/lifetime-gift-cards sendLifetimeCards). Admins only.
 *  POST { customerIds: 1..50 customer gids, batchId: uuid, confirm: true }. The program must be live; one
 *  batch id makes at most BATCH_CAP cards. WRITES TO SHOPIFY: giftCardCreate (Shopify emails each card). */
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const v = sendInput(await req.json().catch(() => null))
  if ('error' in v) return NextResponse.json({ error: v.error }, { status: 400 })
  const { customerIds, batchId } = v.value
  // the grants table is the lock: no database, no send
  if (!listerDbEnabled()) return NextResponse.json({ error: 'The Lister database is not configured' }, { status: 503 })
  const program = await getProgram(LIFETIME_SLUG)
  if (!program) return NextResponse.json({ error: `No "${LIFETIME_SLUG}" program (migration 20261008120000 not applied?)` }, { status: 409 })
  if (program.status !== 'live') return NextResponse.json({ error: `Program is ${program.status} — set it live in Edit program to send` }, { status: 409 })
  const inBatch = await countGrants(program.id, batchId)
  if (inBatch === null) return NextResponse.json({ error: 'Could not read the gift card ledger' }, { status: 503 })
  if (inBatch + customerIds.length > BATCH_CAP) return NextResponse.json({ error: `One send makes at most ${BATCH_CAP} cards` }, { status: 400 })
  try {
    return NextResponse.json(await sendLifetimeCards(clientFromEnv(), { program, customerIds, batchId, actor: { name: user.name, role: user.role } }))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
