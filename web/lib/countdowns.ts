/**
 * Countdown windows that live in theme template files. Two shapes:
 *  - section settings: `ea_start` / `ea_end` ("YYYY-MM-DD HH:MM", IST) + `ea_hours` repeat cycle
 *    (behtar-cotton-launch, gap-twill-launch engines)
 *  - custom-liquid scripts: `var START = new Date('YYYY-MM-DDTHH:MM:SS+05:30')`, `END`, `CYCLE = N * 3600000`
 *    (pre-launch / combo PDP blocks; older `startDate` / `endDate` / `targetDate` names too)
 * Times are exchanged as "YYYY-MM-DDTHH:MM" IST — the shape <input type="datetime-local"> speaks.
 */

export interface Countdown {
  file: string
  key: string            // section id, or "section/block" for a script block
  label: string          // section type or block name
  kind: 'settings' | 'script'
  start: string | null   // YYYY-MM-DDTHH:MM (IST)
  end: string | null
  hours: number | null   // repeat cycle; null = one-shot
}

export interface CountdownPatch {
  key: string
  start: string | null
  end: string | null
  hours: number | null
}

export const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

interface Block { type?: string; name?: string; disabled?: boolean; settings?: Record<string, unknown> }
interface Section { type?: string; disabled?: boolean; settings?: Record<string, unknown>; blocks?: Record<string, Block> }
interface Template { sections?: Record<string, Section> }

const HEADER = /^(?:\s*\/\*[\s\S]*?\*\/)+\s*/
const DATE_VAR = /\b(START|startDate|END|endDate|targetDate)(\s*=\s*new Date\()(['"])([^'"]+)\3\)/g
const CYCLE = /(\bCYCLE\s*=\s*)(\d+)(\s*\*\s*3600000)/
const ROLE: Record<string, 'start' | 'end'> = { START: 'start', startDate: 'start', END: 'end', endDate: 'end', targetDate: 'end' }

/** Shopify JSON templates carry one or more leading /* … *​/ banners (the auto-generated one, plus
 *  any hand-written note); strip them all and keep them verbatim across a rewrite. */
export function splitTemplate(raw: string): { header: string; body: Template } {
  const header = raw.match(HEADER)?.[0] ?? ''
  return { header, body: JSON.parse(raw.slice(header.length)) as Template }
}
export const joinTemplate = (header: string, body: Template) => header + JSON.stringify(body, null, 2) + '\n'

/** "2026-09-05 12:00" | "2026-09-05T12:00:00+05:30" | "2026-09-05" → "2026-09-05T12:00" */
export function toLocal(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null
  let s = v.trim().replace(' ', 'T')
  if (s.length === 10) s += 'T12:00'
  s = s.slice(0, 16)
  return LOCAL.test(s) ? s : null
}
const toSetting = (local: string) => local.replace('T', ' ')
const toScript = (local: string) => local + ':00+05:30'

function scriptDates(liquid: string): Pick<Countdown, 'start' | 'end' | 'hours'> | null {
  let start: string | null = null, end: string | null = null
  for (const m of liquid.matchAll(DATE_VAR)) {
    const role = ROLE[m[1]]
    if (role === 'start' && !start) start = toLocal(m[4])
    if (role === 'end' && !end) end = toLocal(m[4])
  }
  if (!start && !end) return null
  const c = liquid.match(CYCLE)
  return { start, end, hours: c ? Number(c[2]) : null }
}

export function parseCountdowns(file: string, raw: string): Countdown[] {
  const { body } = splitTemplate(raw)
  const out: Countdown[] = []
  for (const [sid, sec] of Object.entries(body.sections ?? {})) {
    if (sec.disabled) continue
    const st = sec.settings ?? {}
    if (typeof st.ea_end === 'string' || typeof st.ea_start === 'string') {
      out.push({ file, key: sid, label: sec.type ?? sid, kind: 'settings', start: toLocal(st.ea_start), end: toLocal(st.ea_end), hours: typeof st.ea_hours === 'number' ? st.ea_hours : null })
    }
    for (const [bid, b] of Object.entries(sec.blocks ?? {})) {
      const liquid = b.settings?.liquid
      if (b.disabled || typeof liquid !== 'string') continue
      const found = scriptDates(liquid)
      if (found) out.push({ file, key: `${sid}/${bid}`, label: b.name || b.type || bid, kind: 'script', ...found })
    }
  }
  return out
}

/** Rewrite one countdown in place; everything else in the file is untouched (re-serialised 2-space). */
export function applyCountdown(raw: string, p: CountdownPatch): string {
  for (const v of [p.start, p.end]) if (v !== null && !LOCAL.test(v)) throw new Error(`Bad time ${v} — want YYYY-MM-DDTHH:MM`)
  const { header, body } = splitTemplate(raw)
  const [sid, bid] = p.key.split('/')
  const sec = body.sections?.[sid]
  if (!sec) throw new Error(`${p.key} not in template`)
  if (!bid) {
    sec.settings ??= {}
    if (p.start !== null) sec.settings.ea_start = toSetting(p.start)
    if (p.end !== null) sec.settings.ea_end = toSetting(p.end)
    if (p.hours !== null) sec.settings.ea_hours = p.hours
  } else {
    const b = sec.blocks?.[bid]
    const liquid = b?.settings?.liquid
    if (typeof liquid !== 'string') throw new Error(`${p.key} not in template`)
    let next = liquid.replace(DATE_VAR, (all, name: string, mid: string, q: string) => {
      const v = ROLE[name] === 'start' ? p.start : p.end
      return v === null ? all : `${name}${mid}${q}${toScript(v)}${q})`
    })
    if (p.hours !== null) next = next.replace(CYCLE, `$1${p.hours}$3`)
    b!.settings!.liquid = next
  }
  return joinTemplate(header, body)
}
