import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { mainTheme, readThemeFiles, writeThemeFile } from '@/lib/theme-file'
import { parseCountdowns, applyCountdown, LOCAL, type Countdown } from '@/lib/countdowns'

export const runtime = 'nodejs'

/** Template files that carry a launch countdown. Windows are read live from the published theme. */
const PAGES: { file: string; label: string }[] = [
  { file: 'templates/collection.airy-linen-collection.json', label: 'Airy Linen page' },
  { file: 'templates/collection.airy-linen-collection-2.json', label: 'Airy Linen page 2' },
  { file: 'templates/collection.behtar-cotton-3.json', label: 'Behtar Cotton page (v3)' },
  { file: 'templates/collection.behtar-cotton-2.json', label: 'Behtar Cotton page (v2)' },
  { file: 'templates/product.pre-launch.json', label: 'Pre-launch PDP' },
  { file: 'templates/product.combo-product-like-fly.json', label: 'Combo PDP' },
  { file: 'templates/collection.gap-twill2.json', label: 'Gap Twill page (v2)' },
  { file: 'templates/collection.gap-twill.json', label: 'Gap Twill page' },
]
const SIZE_LIMIT = 262144

export type CountdownRow = Countdown & { page: string }

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const client = clientFromEnv()
  let theme
  try {
    theme = await mainTheme(client)
  } catch {
    return NextResponse.json({ error: 'No published theme found' }, { status: 502 })
  }
  const bodies = await readThemeFiles(client, theme.id, PAGES.map(p => p.file))
  const countdowns: CountdownRow[] = []
  const errors: string[] = []
  for (const p of PAGES) {
    const raw = bodies.get(p.file)
    if (raw === undefined) continue
    try {
      for (const c of parseCountdowns(p.file, raw)) countdowns.push({ ...c, page: p.label })
    } catch (e) {
      errors.push(`${p.file}: ${e instanceof Error ? e.message : 'unreadable'}`)
    }
  }
  return NextResponse.json({ theme: theme.name, checkedAt: new Date().toISOString(), countdowns, errors })
}

/** Rewrite one countdown window in the live theme file. */
export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { file, key, start, end, hours } = (await req.json()) as { file?: string; key?: string; start?: unknown; end?: unknown; hours?: unknown }
  const page = PAGES.find(p => p.file === file)
  const timeOk = (v: unknown) => v === null || (typeof v === 'string' && LOCAL.test(v))
  const hoursOk = hours === null || (typeof hours === 'number' && Number.isInteger(hours) && hours >= 1 && hours <= 240)
  if (!page || typeof key !== 'string' || !timeOk(start) || !timeOk(end) || !hoursOk)
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  if (start === null && end === null && hours === null)
    return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })

  const client = clientFromEnv()
  const theme = await mainTheme(client)
  const raw = (await readThemeFiles(client, theme.id, [page.file])).get(page.file)
  if (raw === undefined) return NextResponse.json({ error: `${page.file} is not in the theme` }, { status: 404 })

  let next: string
  try {
    next = applyCountdown(raw, { key, start: start as string | null, end: end as string | null, hours: hours as number | null })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not apply' }, { status: 409 })
  }
  if (Buffer.byteLength(next, 'utf8') > SIZE_LIMIT)
    return NextResponse.json({ error: `${page.file} would exceed Shopify's 256KB file limit` }, { status: 409 })

  const before = parseCountdowns(page.file, raw).find(c => c.key === key)
  await writeThemeFile(client, theme.id, page.file, next, { actor: user.name })
  const row = parseCountdowns(page.file, next).find(c => c.key === key)
  if (!row) return NextResponse.json({ error: 'Written, but the countdown could not be read back' }, { status: 500 })

  const fmt = (c?: Countdown | null) => c ? `${c.start ?? '—'} → ${c.end ?? '—'}${c.hours ? ` every ${c.hours}h` : ''}` : '—'
  void logChange(user.name, user.role, 'Countdown Updated',
    `${page.label} · ${row.label} (${page.file} ${key}) IST: ${fmt(before)} ⇒ ${fmt(row)}`,
    { history: { area: 'prelaunch', subject: `Countdown · ${page.label}` } })

  return NextResponse.json({ countdown: { ...row, page: page.label } as CountdownRow })
}
