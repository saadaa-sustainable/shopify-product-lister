import Link from 'next/link'
import { Panel, Status } from '@/components/kit'
import { loadNightly, type NightlyData } from '@/lib/nightly-data'
import { nextRun, untilText } from '@/lib/subpage-text'
import { istStamp, numberWord, runSeconds, runState, taskLine, type RunState } from '@/lib/nightly-view'

/** Home "Tonight" panel, live: next-run countdown, how the last run went, one row per task.
 *  Server component; it reads the Lister database itself so the Home page only renders it. */

const ICON: Record<RunState, { ring: string; bg: string; path: string }> = {
  ok: { ring: '#5E9E66', bg: 'color-mix(in srgb, #5E9E66 14%, transparent)', path: 'm5 12 5 5 9-10' },
  bad: { ring: '#C2493D', bg: 'color-mix(in srgb, #C2493D 12%, transparent)', path: 'M7 7l10 10M17 7 7 17' },
  cut: { ring: '#E3A82B', bg: 'color-mix(in srgb, #E3A82B 14%, transparent)', path: 'M12 7v6M12 17h.01' },
  run: { ring: 'var(--k-sand)', bg: 'transparent', path: 'M12 8v4l2 2' },
}
const BANNER = {
  ok: { line: 'color-mix(in srgb, #5E9E66 35%, transparent)', bg: 'color-mix(in srgb, #5E9E66 8%, transparent)', ink: 'var(--k-green)' },
  bad: { line: 'color-mix(in srgb, #C2493D 35%, transparent)', bg: 'color-mix(in srgb, #C2493D 7%, transparent)', ink: '#B23A2F' },
  warn: { line: 'color-mix(in srgb, #E3A82B 40%, transparent)', bg: 'color-mix(in srgb, #E3A82B 9%, transparent)', ink: 'var(--k-brown)' },
}

async function settle(ms = 4000): Promise<NightlyData | null> {
  try {
    return await Promise.race([loadNightly(1), new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), ms))])
  } catch { return null }
}

export default async function TonightPanel({ canOpen }: { canOpen: boolean }) {
  const now = new Date()
  const t = now.getTime()
  const data = await settle()
  const last = data?.runs[0] ?? null
  const kids = last ? last.children : []
  const failed = kids.filter(c => runState(c, t) === 'bad').length
  const notOk = kids.filter(c => runState(c, t) !== 'ok').length
  const tone = !last ? null : failed ? 'bad' : notOk || runState(last.run, t) !== 'ok' ? 'warn' : 'ok'
  const tasks = data?.tasks ?? []
  const count = tasks.length || kids.length

  return (
    <Panel id="tonight" className="scroll-mt-16" soft glyph="alarm" title="Tonight, 2:00 AM IST"
      sub={<>Next run in <b className="text-[var(--k-ink)]">{untilText(now, nextRun(now))}</b>{count ? ` · ${numberWord(count)} tasks side by side` : ''}</>}>
      <div className="flex flex-col gap-3.5">
        {last && tone ? (
          <div className="flex items-center justify-between gap-2.5 rounded-[14px] border px-3 py-2.5" style={{ borderColor: BANNER[tone].line, background: BANNER[tone].bg }}>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="k-cap" style={{ color: BANNER[tone].ink }}>Last run</span>
              <b className="text-[13.5px]">
                {istStamp(last.run.started_at)} · {notOk ? `${notOk} of ${kids.length} ${failed ? 'failed' : 'not OK'}` : `all ${kids.length} OK`}
              </b>
            </span>
            <span className="text-[13px] font-medium [font-family:var(--k-mono)]" style={{ color: BANNER[tone].ink }}>{runSeconds(last.run, t)} s</span>
          </div>
        ) : (
          <Status tone="muted">No runs recorded yet</Status>
        )}

        {tasks.length > 0 && (
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {tasks.map(task => {
              const r = task.run
              const st = r ? runState(r, t) : null
              const icon = st ? ICON[st] : null
              const s = (r?.summary ?? {}) as Record<string, unknown>
              const note = !r || !st ? 'No run recorded yet'
                : task.key === 'nightly.loox_reviews' && st === 'ok' && typeof s.products === 'number'
                  ? `${s.products.toLocaleString('en-IN')} of ${Number(s.activeProducts ?? 0).toLocaleString('en-IN')} checked · resumes tonight`
                  : taskLine(task.key, r.summary, st, r.error)
              return (
                <li key={task.key} className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-2.5">
                  <span className="grid h-[26px] w-[26px] place-items-center rounded-full border-[1.5px]" style={{ borderColor: icon?.ring ?? 'var(--k-line-hover)', background: icon?.bg }}>
                    {icon && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={icon.ring} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon.path} /></svg>}
                  </span>
                  <span className="flex min-w-0 flex-col gap-px">
                    <b className="text-[14px]">{task.meta.short}</b>
                    <span className="truncate text-[12px] text-[var(--k-mute)]" title={note}>{note}</span>
                  </span>
                  <span className="text-[12px] text-[var(--k-ink-3)] [font-family:var(--k-mono)]">{r ? `${runSeconds(r, t)} s` : ''}</span>
                </li>
              )
            })}
          </ol>
        )}

        {canOpen && (
          <Link href="/nightly" className="inline-flex min-h-[44px] items-center gap-1.5 self-start text-[14px] font-extrabold text-[var(--k-brown)] no-underline">
            Open Nightly jobs
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        )}
      </div>
    </Panel>
  )
}
