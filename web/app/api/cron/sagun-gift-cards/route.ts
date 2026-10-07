import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { isCronRequest } from '@/proxy'
import { runSagunGiftCards } from '@/lib/sagun-gift-cards'
import { runIdFrom } from '@/lib/nightly-tasks'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/** Saadaa Sagun ₹500 gift cards (lib/sagun-gift-cards): issue after delivery, revoke on cancel/refund.
 *  GET is always a dry run (what WOULD be issued / revoked) — any signed-in member or the cron key.
 *  POST writes — an admin, or the nightly job (x-cron-key); body { action: 'preview' } is a dry run;
 *  body { orderId } handles that one order at once (Shopify Flow calls it when an order is tagged Delivered). */

async function handle(req: NextRequest, dry: boolean, orderId?: string) {
  const isCron = isCronRequest(req)
  const sessionUser = await getSessionUser()
  if (!sessionUser && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!dry && !isCron && sessionUser?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const actor = sessionUser ?? { name: 'Nightly job', role: 'system' }
  try {
    const r = await runSagunGiftCards(clientFromEnv(), { dry, actor, runId: runIdFrom(req), ...(orderId ? { orderId } : {}) })
    return NextResponse.json({ ...r, ...(r.ok ? {} : { error: r.errors.join('; ').slice(0, 500) }) }, { status: r.ok ? 200 : 500 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  return handle(req, true)
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { action?: unknown; orderId?: unknown }
  // { orderId }: just that order, right away (Shopify Flow on "Delivered" tag, or by hand). Numeric ids are
  // accepted too, as Flow sends them.
  const raw = typeof body.orderId === 'number' || typeof body.orderId === 'string' ? String(body.orderId) : ''
  const orderId = /^\d+$/.test(raw) ? `gid://shopify/Order/${raw}` : raw.startsWith('gid://shopify/Order/') ? raw : undefined
  if (raw && !orderId) return NextResponse.json({ error: 'orderId must be an order id' }, { status: 400 })
  return handle(req, body.action === 'preview', orderId)
}
