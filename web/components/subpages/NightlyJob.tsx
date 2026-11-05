'use client'

import { useEffect, useState } from 'react'
import { Clock } from 'lucide-react'
import { NEXT_SYNC, SCHEDULE, agoText, nextRun, runTone, untilText, whenIST, type RunTone } from '@/lib/subpage-text'
import type { LastRun } from '@/lib/subpage-snapshots'

/** The cron, in plain words: when it runs, when it next runs, and how the last run went. */

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const DOT: Record<RunTone, string> = { ok: 'var(--success-mid)', warn: 'var(--warning-mid)', bad: 'var(--error-mid)', idle: 'var(--border-mid)' }

export function NightlyJob({ run, className = '' }: { run: LastRun | null; className?: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])

  const tone = runTone(run, now.getTime())
  const count = (s: string) => run?.pages.filter(p => p.status === s).length ?? 0
  const problems = run?.pages.filter(p => p.reason) ?? []

  return (
    <section aria-labelledby="nightly-job" className={`grid min-w-0 gap-4 rounded-2xl border p-5 @min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] @min-[768px]:p-6 ${className}`}
      style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 flex-none rounded-full" style={{ background: DOT[tone] }} aria-hidden="true" />
          <h2 id="nightly-job" className="font-display m-0 text-[21px] font-semibold leading-tight tracking-[-.015em]">Nightly job</h2>
        </div>
        <p className="m-0 flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-semibold">{SCHEDULE}</span>
          <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-tertiary)' }}>
            <Clock className="h-3.5 w-3.5 self-center" aria-hidden="true" /> Next run in {untilText(now, nextRun(now))}
          </span>
        </p>
        <p className="m-0 text-[13px] leading-normal" style={{ color: 'var(--text-secondary)' }}>
          Rebuilds each Shop All page’s product file with the latest 30-day sales and stock. Runs inside the Lister
          nightly job with size charts, Most Loved tabs, Discover map, Loox reviews and Broken Inventory.
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 rounded-xl px-4 py-3" style={{ background: 'var(--bg-page-alt)', border: '1px solid var(--border-soft)' }}>
        <span className="text-[11px] font-semibold uppercase tracking-[.12em]" style={{ color: 'var(--text-tertiary)' }}>Last run</span>
        {!run ? (
          <span className="text-sm">Not run yet — first run tonight {NEXT_SYNC}</span>
        ) : (
          <>
            <span className="text-sm font-semibold">
              {agoText(run.ts, now)} <span className="font-normal" style={{ color: 'var(--text-tertiary)' }}>· {whenIST(run.ts, now)} IST</span>
            </span>
            <span className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {run.trigger === 'cron' ? 'Nightly job' : `Sync now · ${run.by}`}
              {run.durationMs > 0 && ` · took ${Math.max(1, Math.round(run.durationMs / 1000))} s`}
            </span>
            {run.error ? (
              <span className="text-[13px] font-semibold" style={{ color: 'var(--error-text)' }}>The run failed: {run.error}</span>
            ) : (
              <span className="text-[13px]">
                {plural(count('written'), 'page')} written · {count('unchanged')} unchanged
                {count('refused') > 0 && <span style={{ color: 'var(--warning-text)' }}> · {count('refused')} refused</span>}
                {count('failed') > 0 && <span style={{ color: 'var(--error-text)' }}> · {count('failed')} failed</span>}
              </span>
            )}
            {problems.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs [overflow-wrap:anywhere]" style={{ color: 'var(--text-secondary)' }}>
                {problems.map(p => <li key={p.title}><b>{p.title}</b> — {p.reason}</li>)}
              </ul>
            )}
          </>
        )}
        <div className="-my-2.5 flex flex-wrap gap-x-4">
          <a href="#sync-history" className="inline-flex min-h-11 items-center text-[13px] font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ color: 'var(--text-link)' }}>Run log ↓</a>
          <a href="/nightly" className="inline-flex min-h-11 items-center text-[13px] font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ color: 'var(--text-link)' }}>All nightly tasks →</a>
        </div>
      </div>
    </section>
  )
}
