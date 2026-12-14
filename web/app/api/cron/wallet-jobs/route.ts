import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { isCronRequest } from '@/proxy'
import { listerDbEnabled } from '@/lib/lister-db'
import { advanceJob, runningJobs } from '@/lib/wallet-job'

export const runtime = 'nodejs'
export const maxDuration = 300
export const dynamic = 'force-dynamic'

/** Every 5 minutes: moves running wallet bulk jobs (lib/wallet-job) one or more steps, so a big sheet finishes with
 *  nobody keeping the page open. Cron key only. Does nothing when no job runs. */
export async function GET(req: NextRequest) {
  if (!isCronRequest(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!listerDbEnabled()) return NextResponse.json({ ok: true, skipped: 'Lister database is not configured' })
  const out: Record<string, string> = {}
  for (const id of await runningJobs()) {
    out[id] = await advanceJob(clientFromEnv(), id, 240_000).then(s => s ?? 'none', e => `error: ${e instanceof Error ? e.message : e}`)
  }
  return NextResponse.json({ ok: true, jobs: out })
}
