import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { isCronRequest } from '@/proxy'
import { listerDbEnabled } from '@/lib/lister-db'
import { discoverHolders, importHolder, resendLine, staleAccounts, stalePending, syncAccount } from '@/lib/wallet'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/** Wallet nightly (lib/wallet): rereads each known customer's Shopify store credit history (spent at checkout,
 *  expired, reverted, credit added in Shopify) into wallet_lines and refreshes balances + expiry figures; then sends
 *  again any Lister line still pending after 10 minutes (only after checking Shopify does not already have it).
 *  It also finds new holders (credit added in Shopify admin, GoKwik, flows): it reads last night's read-only bulk
 *  query of every customer's store credit account, imports the ones not in the wallet, then starts the next one.
 *  GET = dry run (counts what it would do) for any member or the cron key; POST = run, admin or the nightly job. */

const BUDGET_MS = 240_000

async function handle(req: NextRequest, dry: boolean) {
  const isCron = isCronRequest(req)
  const user = await getSessionUser()
  if (!user && !isCron) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!dry && !isCron && user?.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!listerDbEnabled()) return NextResponse.json({ ok: true, skipped: 'Lister database is not configured' })
  const started = Date.now()
  try {
    const [accounts, pending] = await Promise.all([staleAccounts(400), stalePending()])
    const client = clientFromEnv()
    const errors: string[] = []
    const disc = await discoverHolders(client, { start: !dry }).catch(e => { errors.push(`discover: ${e instanceof Error ? e.message : e}`); return { status: 'error', found: [] as string[], started: false } })
    if (dry) return NextResponse.json({ ok: true, dry: true, accountsToSync: accounts.length, pendingToRetry: pending.length, holdersQuery: disc.status, newHolders: disc.found.length })
    let synced = 0, retried = 0, imported = 0
    for (const id of disc.found) {
      if (Date.now() - started > BUDGET_MS) break
      try { await importHolder(client, id); imported++ } catch (e) { errors.push(`import ${id}: ${e instanceof Error ? e.message : e}`) }
    }
    for (const id of pending) {
      if (Date.now() - started > BUDGET_MS) break
      try { await resendLine(client, id); retried++ } catch (e) { errors.push(`WL-${id}: ${e instanceof Error ? e.message : e}`) }
    }
    for (const id of accounts) {
      if (Date.now() - started > BUDGET_MS) break
      try { await syncAccount(client, id); synced++ } catch (e) { errors.push(`${id}: ${e instanceof Error ? e.message : e}`) }
    }
    const ok = errors.length === 0
    return NextResponse.json({ ok, imported, newHolders: disc.found.length, holdersQuery: disc.status, nextQueryStarted: disc.started, synced, retried, left: accounts.length - synced, errors: errors.slice(0, 20), ...(ok ? {} : { error: errors.slice(0, 3).join('; ').slice(0, 500) }) }, { status: ok ? 200 : 500 })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export const GET = (req: NextRequest) => handle(req, true)
export const POST = (req: NextRequest) => handle(req, false)
