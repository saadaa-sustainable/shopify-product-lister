import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { listerDbEnabled } from '@/lib/lister-db'
import {
  accountsFor, customerCard, getAccount, getCustomer, getLine, KeyReused, listAccounts, later, listLines, overview, postLine, recordedLine, resendLine, searchCustomers, syncAccount,
} from '@/lib/wallet'
import { canUseWallet, checkAdjust, KIND_LABEL, limitError, lineCode, maySendAgain } from '@/lib/wallet-rules'

export const runtime = 'nodejs'
export const maxDuration = 60
export const dynamic = 'force-dynamic'

/** Wallet page data (lib/wallet): admins and the store credit roles, each add or deduct capped by role
 *  (lib/wallet-rules WALLET_LIMIT).
 *  GET ?view=overview | accounts (&q &filter=expiring &page) | lines (&customer &direction &source &status &batch &page)
 *      | customer (&id) | line (&id) | search (&q: live Shopify customer search)
 *  POST { action: 'adjust', customerId, key, direction, kind, amount, reason, orderRef?, teamNote?, expiresOn?, confirm: true }
 *       — WRITES Shopify store credit; { action: 'resend', id } — send a pending line again (checks Shopify first);
 *       { action: 'sync', customerId } — reread one customer's Shopify history. */

async function admin(needsDb = true) {
  const user = await getSessionUser()
  if (!user) return { res: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!canUseWallet(user.role)) return { res: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  if (needsDb && !listerDbEnabled()) return { res: NextResponse.json({ error: 'The Lister database is not configured' }, { status: 503 }) }
  return { user }
}
const err = (e: unknown, status = 500) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
const gid = (s: string | null) => (s && /^gid:\/\/shopify\/Customer\/\d+$/.test(s) ? s : s && /^\d+$/.test(s) ? `gid://shopify/Customer/${s}` : null)

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  // Customer search only needs Shopify; wallet rows are a bonus, so it works even if the wallet store is down.
  const a = await admin(p.get('view') !== 'search')
  if (a.res) return a.res
  const page = Number(p.get('page') ?? 0) || 0
  try {
    switch (p.get('view') ?? 'overview') {
      case 'overview': return NextResponse.json(await overview())
      case 'accounts': return NextResponse.json(await listAccounts({ q: p.get('q') ?? '', filter: p.get('filter') === 'expiring' ? 'expiring' : 'all', page }))
      case 'lines': {
        const d = p.get('direction')
        return NextResponse.json(await listLines({
          customer: gid(p.get('customer')) ?? undefined, direction: d === 'credit' || d === 'debit' ? d : undefined,
          source: p.get('source') ?? undefined, status: p.get('status') ?? undefined, batch: p.get('batch') ?? undefined, page,
          q: p.get('q') ?? undefined, days: Number(p.get('days')) || undefined,
        }))
      }
      case 'customer': {
        const id = gid(p.get('id'))
        if (!id) return err('Customer id is missing', 400)
        const [account, customer, lines] = await Promise.all([getAccount(id), getCustomer(clientFromEnv(), id), listLines({ customer: id, page })])
        if (!customer) return err('No such Shopify customer', 404)
        return NextResponse.json({ account, customer: customerCard(customer), lines })
      }
      case 'line': {
        const line = await getLine(Number(p.get('id')))
        return line ? NextResponse.json({ line }) : err('No such line', 404)
      }
      case 'search': {
        const q = (p.get('q') ?? '').trim()
        if (q.length < 2) return NextResponse.json({ customers: [] })
        const cards = (await searchCustomers(clientFromEnv(), q)).map(customerCard)
        const acc = listerDbEnabled() ? await accountsFor(cards.map(c => c.id)).catch(() => new Map()) : new Map()
        return NextResponse.json({ customers: cards.map(c => {
          const a = acc.get(c.id)
          return { ...c, expiry_known: !!a?.history_loaded_at, expiring_30d: a?.expiring_30d ?? 0, next_expiry_on: a?.next_expiry_on ?? null, last_line_at: a?.last_line_at ?? null }
        }) })
      }
      default: return err('Unknown view', 400)
    }
  } catch (e) { return err(e) }
}

export async function POST(req: NextRequest) {
  const a = await admin()
  if (a.res) return a.res
  const user = a.user!
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return err('Invalid JSON', 400)
  const client = clientFromEnv()
  try {
    if (body.action === 'resend') {
      if (user.role !== 'admin') {
        const old = await getLine(Number(body.id))
        if (!old) return err('No such line', 404)
        if (!maySendAgain(user.role, user.email, old.actor)) return err('You can only send again a line you created. Ask a store credit lead or an admin.', 403)
        const over = limitError(user.role, Number(old.amount)) // sending moves the money, so today's limit applies
        if (over) return err(over, 403)
      }
      const line = await resendLine(client, Number(body.id))
      await logChange(user.name, user.role, 'Wallet line sent again', `${lineCode(line.id)} ${line.status}`, { entryType: 'Change', db: { after: { id: line.id, status: line.status } } })
      return NextResponse.json({ line })
    }
    if (body.action === 'sync') {
      const id = gid(String(body.customerId ?? ''))
      if (!id) return err('Customer id is missing', 400)
      return NextResponse.json({ account: await syncAccount(client, id) })
    }
    if (body.action !== 'adjust') return err('Unknown action', 400)

    const id = gid(String(body.customerId ?? ''))
    const key = String(body.key ?? '')
    if (!id) return err('Pick a customer', 400)
    if (!/^[\w:-]{8,80}$/.test(key)) return err('Missing request key', 400)
    if (body.confirm !== true) return err('Adding or deducting store credit needs confirming', 400)
    // A retry of a recorded request answers with that line before any balance check (its own deduct would fail it).
    const asked = checkAdjust(body, null, '', user.role) // no "after today" check: a retry after midnight repeats yesterday's date
    if ('error' in asked) return err(asked.error, 400)
    const had = await recordedLine(key, { ...asked.value, customerGid: id })
    if (had) return NextResponse.json({ line: had, account: null, repeated: true }, { status: had.status === 'failed' ? 422 : 200 })
    const t0 = Date.now()
    const customer = await getCustomer(client, id)
    if (!customer) return err('No such Shopify customer', 404)
    const t1 = Date.now()
    const live = customerCard(customer).balance
    const v = checkAdjust(body, live, undefined, user.role)
    if ('error' in v) return err(v.error, 400)
    const r = await postLine(client, { ...v.value, customer, key, actor: user.email, source: 'lister', defer: true })
    const t2 = Date.now()
    if (!r.repeated) {
      const l = v.value
      later(() => logChange(user.name, user.role, l.direction === 'credit' ? 'Store credit added' : 'Store credit deducted',
        `${lineCode(r.line.id)} ${l.direction === 'credit' ? '+' : '−'}₹${l.amount} ${KIND_LABEL[l.kind]} for ${customerCard(customer).name} (${id.split('/').pop()}) — ${l.reason}${l.orderRef ? ` · ${l.orderRef}` : ''}${l.expiresOn ? ` · expires ${l.expiresOn}` : ''} · ${r.line.status}`,
        { entryType: 'Change', db: { before: { balance: live }, after: { balance: r.line.balance_after, line: r.line.id, status: r.line.status } } }))
    }
    // Server-Timing: shopify-customer = reading the customer, move = ledger + Shopify credit/debit; the history line,
    // account refresh and change log run after this answer.
    return NextResponse.json({ line: r.line, account: r.account, repeated: r.repeated }, { status: r.line.status === 'failed' ? 422 : 200,
      headers: { 'Server-Timing': `customer;dur=${t1 - t0}, move;dur=${t2 - t1}` } })
  } catch (e) { return err(e, e instanceof KeyReused ? 409 : 500) }
}
