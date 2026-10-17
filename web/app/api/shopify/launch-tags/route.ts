import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import {
  readLaunches, writeLaunches, missingCodes, launchOrders, tagOrders, parseLaunches, validateLaunch, diffLaunches,
  serialize, type LaunchEntry,
} from '@/lib/launch-tags'

export const runtime = 'nodejs'

const allowed = (role: string) => role === 'admin' || role === 'uploader'

// GET — the launch list. ?orders=<index> → that launch's orders inside its tagging window.
export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || !allowed(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const client = clientFromEnv()
    const { raw, launches } = await readLaunches(client)
    const idx = req.nextUrl.searchParams.get('orders')
    if (idx === null) return NextResponse.json({ launches, raw })
    const e = launches[Number(idx)]
    if (!e) return NextResponse.json({ error: 'No such launch' }, { status: 404 })
    return NextResponse.json(await launchOrders(client, e))
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Read failed' }, { status: 500 })
  }
}

// PUT { launches, expected } — replace the whole list. `expected` is the raw value the screen loaded, so an edit
// made meanwhile (Shopify admin, another tab) is never silently overwritten.
export async function PUT(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || !allowed(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = (await req.json()) as { launches: LaunchEntry[]; expected: string }
    const next = parseLaunches(JSON.stringify(body.launches ?? []))
    const errors = next.flatMap((e, i) => validateLaunch(e).map(m => `${e.name || `Launch ${i + 1}`}: ${m}`))
    if (errors.length) return NextResponse.json({ error: errors.join(' · ') }, { status: 400 })

    const client = clientFromEnv()
    const { shopId, raw, launches: before } = await readLaunches(client)
    if (serialize(parseLaunches(raw)) !== serialize(parseLaunches(body.expected)))
      return NextResponse.json({ error: 'The launch list changed since this page loaded — reload and redo your edit.' }, { status: 409 })

    // Only codes that are new to the list cost a lookup; stored ones were checked when they were added.
    const known = new Set(before.flatMap(e => e.codes))
    const fresh = [...new Set(next.flatMap(e => e.codes))].filter(c => !known.has(c))
    const missing = await missingCodes(client, fresh)
    if (missing.length) return NextResponse.json({ error: `No product SKU starts with ${missing.join(', ')}` }, { status: 400 })

    const changes = diffLaunches(before, next)
    if (!changes.length) return NextResponse.json({ launches: before, raw })
    await writeLaunches(client, shopId, next)
    const after = await readLaunches(client)

    logChange(user.name, user.role, 'Launch Order Tags Updated', changes.join('; '), {
      history: { area: 'prelaunch', subject: 'Launch tags', changes },
      db: { before: serialize(before), after: serialize(after.launches) },
    })
    return NextResponse.json({ launches: after.launches, raw: after.raw })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Save failed' }, { status: 500 })
  }
}

// POST { index, name, ids } — add the launch's order tag to orders the Flow missed. Only ids that really are
// untagged orders of that launch are tagged; the tag itself always comes from the stored list.
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || !allowed(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = (await req.json()) as { index: number; name: string; ids: string[] }
    const client = clientFromEnv()
    const { launches } = await readLaunches(client)
    const e = launches[body.index]
    if (!e || e.name !== body.name) return NextResponse.json({ error: 'The launch list changed — reload.' }, { status: 409 })
    const current = await launchOrders(client, e)
    const want = new Set(body.ids ?? [])
    const targets = current.orders.filter(o => !o.tagged && want.has(o.id))
    if (!targets.length) return NextResponse.json({ error: 'Nothing left to tag' }, { status: 400 })

    const errors = await tagOrders(client, e.tag, targets.map(o => o.id))
    if (errors.length) return NextResponse.json({ error: errors.join('; ') }, { status: 400 })

    const names = targets.map(o => o.name)
    logChange(user.name, user.role, 'Launch Orders Tagged',
      `"${e.tag}" (${e.codes.join(', ')}) added to ${names.length} order(s): ${names.slice(0, 20).join(', ')}${names.length > 20 ? '…' : ''}`,
      { history: { area: 'prelaunch', subject: `Launch tags · ${e.name}`, changes: [`Tagged ${names.join(', ')} "${e.tag}"`] } })
    return NextResponse.json(await launchOrders(client, e))
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Tagging failed' }, { status: 500 })
  }
}
