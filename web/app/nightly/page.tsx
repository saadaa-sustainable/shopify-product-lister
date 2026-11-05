import type { ReactNode } from 'react'
import { IdChip, PageHero, Panel, StatStrip, Status, StickyTabs, type Stat } from '@/components/kit'
import { loadNightly } from '@/lib/nightly-data'
import { runCounts } from '@/lib/lister-db'
import {
  ALERT_TO, LIMIT_S, STATE_TONE, STATE_WORD, TASK_CAP_S, TRIGGER_LABEL, historyLine, istStamp, looxCoverage, nextRunIST,
  numberWord, runPill, runSeconds, runState, runWindow, sortByTask, squares, squaresLabel, taskLine, taskMeta, whatChanged,
  type Tone,
} from '@/lib/nightly-view'

export const dynamic = 'force-dynamic'

const CARD = 'rounded-[18px] border border-[var(--k-line-2)] bg-[var(--k-paper)]'
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const n = (v: number) => v.toLocaleString('en-IN')

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`k-pill k-pill--${tone}`}>{children}</span>
}

export default async function NightlyPage() {
  const now = new Date()
  const t = now.getTime()
  const { dbOn, tasks, runs } = await loadNightly(10)
  const latest = runs[0] ?? null
  const counts = await Promise.all(runs.map(r => runState(r.run, t) === 'ok' || r === latest
    ? runCounts([r.run.id, ...r.children.map(c => c.id)], runWindow(r.run).from, runWindow(r.run).to) : null))
  const latestCounts = counts[0] ?? null

  const kids = latest ? sortByTask(latest.children, c => c.job_key) : []
  const pill = latest ? runPill(latest.run, latest.children, t) : null
  const okCount = kids.filter(c => runState(c, t) === 'ok').length
  const runOf = (key: string) => tasks.find(x => x.key === key)?.run ?? null
  const loox = runOf('nightly.loox_reviews')?.summary as Record<string, unknown> | undefined
  const subRun = runOf('nightly.subpages')
  const dhRun = runOf('nightly.dhv2_snapshots')
  const subChanged = whatChanged(subRun?.summary)
  const changed = whatChanged(subRun?.summary, dhRun?.summary)
  const tabsRun = runOf('nightly.most_loved_tabs')
  const discRun = runOf('nightly.discover_map')
  const word = numberWord(tasks.length || kids.length)

  const stats: Stat[] = latest ? [
    { value: istStamp(latest.run.started_at), label: `last run (${TRIGGER_LABEL[latest.run.trigger] ?? latest.run.trigger})` },
    { value: <span style={{ color: okCount === kids.length ? 'var(--k-green)' : 'var(--k-rust)' }}>{okCount} / {kids.length}</span>, label: 'tasks OK' },
    { value: `${runSeconds(latest.run, t)} s`, label: `of ${LIMIT_S} s limit` },
    { value: num(loox?.products) !== null ? `${n(num(loox?.products)!)} / ${n(num(loox?.activeProducts) ?? 0)}` : '—', label: 'Loox products this run' },
    { value: subChanged ? n(subChanged.moved) : '—', label: 'colours moved on Shop All pages' },
  ] : []

  return (
    <div className="@container flex flex-col gap-[18px]">
      <PageHero
        glyph="alarm"
        kicker="Operations · Nightly job"
        title={<>Nightly jobs {pill && <Pill tone={pill.tone}>Last run {pill.text}</Pill>}</>}
        text={<>Every night at <b>02:00 IST</b> (20:30 UTC) Vercel starts the Lister’s nightly job. {tasks.length ? `${word[0].toUpperCase()}${word.slice(1)} store-upkeep tasks` : 'Its store-upkeep tasks'} run side by side, each one is recorded, and if any fails an email goes to <b>{ALERT_TO}</b>.</>}
        actions={<>
          <a href="#run-now" className="k-btn k-btn--y">Run now</a>
          <a href="#history" className="k-btn">Run history</a>
          <span className="k-ps basis-full">Next run <b className="text-[var(--k-ink)]">{nextRunIST(now)}</b></span>
        </>}
        art={kids.length > 0 && (
          <div className={`${CARD} flex flex-col gap-[8px] p-4`} aria-label="Last run, seconds per task">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="k-cap">Last run · {istStamp(latest!.run.started_at)} IST</span>
              <span className="k-ps [font-family:var(--k-mono)]">0 s → {LIMIT_S} s limit</span>
            </div>
            {kids.map(c => {
              const s = runSeconds(c, t), st = runState(c, t)
              return (
                <div key={c.id} className="grid grid-cols-[92px_minmax(0,1fr)_auto] items-center gap-[10px] text-[12px] @min-[480px]:grid-cols-[118px_minmax(0,1fr)_48px]">
                  <span className="truncate font-semibold" title={taskMeta(c.job_key).title}>{taskMeta(c.job_key).short}</span>
                  <span className="k-bar !h-3">
                    <i className={st === 'bad' ? 'is-bad' : st === 'cut' ? 'is-cut' : ''} style={{ width: `${Math.min(100, (s / LIMIT_S) * 100).toFixed(1)}%` }} />
                    <span className="absolute -bottom-[5px] -top-[5px] border-l-[1.5px] border-dashed border-[#C2493D]" style={{ left: `${(TASK_CAP_S / LIMIT_S) * 100}%` }} aria-hidden="true" />
                  </span>
                  <span className="whitespace-nowrap text-right [font-family:var(--k-mono)]">{s} s</span>
                </div>
              )
            })}
            <span className="k-ps">Dashed line = {TASK_CAP_S} s per-task cap · whole job must finish inside Vercel’s {LIMIT_S} s.</span>
          </div>
        )}
      />

      {stats.length > 0 && <div className="k-stat-odd"><StatStrip items={stats} /></div>}

      <StickyTabs items={[
        { id: 'tasks', label: 'Tasks', count: tasks.length || undefined },
        { id: 'history', label: 'Run history', count: runs.length || undefined },
        { id: 'changed', label: 'What changed' },
        { id: 'how', label: 'How it works' },
      ]} />

      {/* ── Tasks ── */}
      <Panel id="tasks" className="scroll-mt-16" title={tasks.length ? `The ${word} task${tasks.length === 1 ? '' : 's'}` : 'Tasks'}
        actions={<span className="k-ps hidden text-right @min-[640px]:inline">They start together; the slowest sets the run time.</span>}>
        {tasks.length ? (
          <div className="flex flex-col gap-[10px]">
            {tasks.map((task, i) => {
              const r = task.run
              const st = r ? runState(r, t) : null
              const cov = task.key === 'nightly.loox_reviews' && r ? looxCoverage(r.summary) : null
              return (
                <article key={task.key} className={`${CARD} grid grid-cols-[36px_minmax(0,1fr)] items-start gap-3 p-4 @min-[760px]:grid-cols-[44px_minmax(0,1fr)_220px] @min-[760px]:gap-4`}>
                  <span className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--k-line-2)] bg-[var(--k-chip-bg)] text-[14px] font-semibold">{i + 1}</span>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="m-0 text-[15px] font-semibold">{task.meta.title}</h3>
                      <IdChip>{task.key}</IdChip>
                    </div>
                    <p className="m-0 text-[13px] leading-normal text-[var(--k-ink-3)]">{task.meta.does}</p>
                    <span className="k-ps"><b className="text-[var(--k-brown)]">Writes:</b> {task.meta.writes}</span>
                    {cov && (
                      <div className="mt-1 flex max-w-[420px] flex-col gap-1">
                        <span className="k-bar" role="img" aria-label={cov.label}><i style={{ width: `${cov.pct}%` }} /></span>
                        <span className="k-ps">{cov.label}</span>
                      </div>
                    )}
                  </div>
                  <div className="col-span-full flex min-w-0 flex-col items-start gap-1.5 @min-[760px]:col-span-1">
                    {r && st ? <>
                      <Pill tone={STATE_TONE[st]}>{STATE_WORD[st]} · {runSeconds(r, t)} s</Pill>
                      <span className="text-[12.5px] leading-snug text-[var(--k-ink-3)] [overflow-wrap:anywhere]">{taskLine(task.key, r.summary, st, r.error)}</span>
                      <span className="k-ps">{istStamp(r.started_at)} IST</span>
                    </> : <span className="k-ps">No run recorded yet</span>}
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <Status tone="muted">{dbOn ? 'No runs recorded yet' : 'The Lister database is not connected here, so no runs can be shown'}</Status>
        )}
      </Panel>

      {/* ── Run history ── */}
      <Panel id="history" className="scroll-mt-16" title="Run history"
        actions={<span className="k-ps hidden text-right @min-[640px]:inline">Squares = the tasks: <b className="text-[var(--k-green)]">OK</b> · <b className="text-[var(--k-rust)]">failed</b> · <b className="text-[var(--k-brown)]">cut off</b></span>}>
        {runs.length ? (
          <div className="flex flex-col">
            {runs.map(({ run, children }, i) => {
              const p = runPill(run, children, t)
              const sq = squares(children, t)
              return (
                <div key={run.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-[var(--k-line-2)] px-1 py-3.5 first:border-t-0 @min-[760px]:grid-cols-[130px_150px_auto_minmax(0,1fr)] @min-[760px]:gap-x-4 @min-[760px]:px-2">
                  <span className="flex flex-col gap-0.5">
                    <b className="[font-family:var(--k-mono)] text-[13px]">{istStamp(run.started_at)}</b>
                    <span className="k-ps">{TRIGGER_LABEL[run.trigger] ?? run.trigger}</span>
                  </span>
                  <span className="justify-self-end @min-[760px]:justify-self-start"><Pill tone={p.tone}>{p.text}</Pill></span>
                  <span className="flex flex-wrap gap-[4px]" role="img" aria-label={squaresLabel(sq.map(s => s.state))}>
                    {sq.map(s => <span key={s.key} className={`k-sq k-sq--${s.state}`} title={`${taskMeta(s.key).short}: ${STATE_WORD[s.state]}`} />)}
                  </span>
                  <span className="k-ps col-span-full [overflow-wrap:anywhere] @min-[760px]:col-span-1 @min-[760px]:text-right">{historyLine(run, children, t, counts[i])}</span>
                </div>
              )
            })}
          </div>
        ) : (
          <Status tone="muted">{dbOn ? 'No runs recorded yet' : 'The Lister database is not connected here'}</Status>
        )}
      </Panel>

      {/* ── What changed ── */}
      <Panel id="changed" className="scroll-mt-16" title="What changed on the store · last run"
        actions={(subRun || dhRun) && <span className="k-ps hidden text-right @min-[760px]:inline">{istStamp((subRun ?? dhRun)!.started_at)} · {[subRun && 'Shop All pages re-ranked by 30-day sales + live stock', dhRun && 'Dhanteras page snapshots'].filter(Boolean).join(' · ')}</span>}>
        {changed ? <>
          <div className="mb-3.5 flex flex-wrap gap-2">
            {[[changed.moved, 'colours moved'], [changed.pages.length, 'pages changed'], [changed.left, 'products left a page'], [changed.same.length, 'pages unchanged']].map(([k, w]) => (
              <span key={w} className="rounded-full border border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-3 py-1.5 text-[12.5px] text-[var(--k-ink-3)]"><b className="text-[var(--k-ink)]">{n(k as number)}</b> {w}</span>
            ))}
          </div>
          <div className="flex flex-col gap-3">
            {changed.pages.map(pg => (
              <article key={pg.title} className={`${CARD} flex flex-col gap-3 p-4`}>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="m-0 text-[15px] font-semibold">{pg.title}</h3>
                  <Pill tone={pg.tone}>{pg.tag}</Pill>
                  <span className="k-ps">{pg.count}</span>
                </div>
                {pg.groups.map(g => (
                  <div key={g.who} className="flex flex-col gap-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="k-cap">{g.who}</span>
                      <span className="text-[13px] leading-normal text-[var(--k-ink-3)]">{g.sub}</span>
                    </div>
                    {g.moves.length > 0 && (
                      <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0 @min-[560px]:grid-cols-[repeat(auto-fill,minmax(210px,1fr))]">
                        {g.moves.map(m => (
                          <li key={m.key} className="flex min-w-0 items-center gap-2.5 rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-panel)] p-2">
                            {m.img
                              // eslint-disable-next-line @next/next/no-img-element
                              ? <img src={m.img} alt="" width={52} height={66} loading="lazy" className="h-[66px] w-[52px] flex-none rounded-[10px] bg-[var(--k-chip-bg)] object-contain" />
                              : <span className="h-[66px] w-[52px] flex-none rounded-[10px] bg-[var(--k-chip-bg)]" />}
                            <span className="flex min-w-0 flex-col gap-0.5">
                              <b className="truncate text-[13px]">{m.colour}</b>
                              <span className="k-ps truncate">{m.style}</span>
                              {m.from !== m.to && (
                                <span className="[font-family:var(--k-mono)] text-[12px] font-medium" style={{ color: m.up ? 'var(--k-green)' : '#B23A2F' }}>
                                  #{m.from} → #{m.to} <span aria-hidden="true">{m.up ? '▲' : '▼'}</span><span className="sr-only">{m.up ? 'up' : 'down'}</span>
                                </span>
                              )}
                              {m.was && <span className="truncate text-[12px] text-[var(--k-ink-3)]">was {m.was}{m.from === m.to ? ` · #${m.to}` : ''}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
                {pg.removed.length > 0 && (
                  <div className="flex flex-col gap-1 rounded-xl border border-dashed border-[color-mix(in_srgb,#C2493D_30%,transparent)] bg-[color-mix(in_srgb,#C2493D_5%,transparent)] px-3 py-2.5">
                    <span className="k-cap !text-[var(--k-rust)]">Left this page</span>
                    <span className="text-[13px] text-[var(--k-ink-3)] [overflow-wrap:anywhere]">{pg.removed.join(' · ')}</span>
                  </div>
                )}
              </article>
            ))}
            {changed.same.length > 0 && (
              <div className={`${CARD} flex flex-col gap-2 p-4`}>
                <span className="k-cap">No change tonight</span>
                <div className="flex flex-wrap gap-2">
                  {changed.same.map(s => <span key={s} className="rounded-[10px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-2.5 py-1.5 text-[12.5px] text-[var(--k-ink-3)]">{s}</span>)}
                </div>
              </div>
            )}
          </div>
        </> : (
          <Status tone="muted">{subRun || dhRun ? 'The last run left no page-by-page result' : 'No sub-page run recorded yet'}</Status>
        )}
        {latest && (
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 @min-[640px]:grid-cols-3">
            {[
              ['Most Loved tabs', tabsRun ? taskLine('nightly.most_loved_tabs', tabsRun.summary, runState(tabsRun, t), tabsRun.error) : 'No run recorded'],
              ['Discover map', discRun ? taskLine('nightly.discover_map', discRun.summary, runState(discRun, t), discRun.error) : 'No run recorded'],
              ['Theme files', latestCounts ? `${n(latestCounts.themeFiles)} rewritten · ${n(latestCounts.snapshots)} snapshots · ${n(latestCounts.changes)} change-log rows` : 'Not available'],
            ].map(([cap, text]) => (
              <div key={cap} className="flex flex-col gap-1 rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] p-3">
                <span className="k-cap">{cap}</span>
                <span className="text-[13px] [overflow-wrap:anywhere]">{text}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {/* ── Run it now ── */}
      <Panel id="run-now" className="scroll-mt-16">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-[22px] @min-[760px]:grid-cols-2">
          <div>
            <h2 className="k-pt">Run it now</h2>
            <ol className="mb-0 mt-2.5 flex flex-col gap-2 pl-[18px] text-[13px] leading-normal text-[var(--k-ink-3)]">
              <li>Vercel → <b>saadaa-product-lister</b> → Settings → <b>Cron Jobs</b>.</li>
              <li>Press <b>Run</b> next to <IdChip>/api/cron/nightly</IdChip>.</li>
              <li>Come back here after ~5 minutes — the new run shows at the top of Run history.</li>
            </ol>
          </div>
          <div>
            <div className="rounded-[14px] border border-[color-mix(in_srgb,#E3A82B_40%,transparent)] bg-[color-mix(in_srgb,#E3A82B_10%,transparent)] p-3 text-[12.5px] leading-normal text-[var(--k-ink-2)]">
              A manual run does exactly what 02:00 does — it rewrites the live theme files and product metafields listed here.
            </div>
            <h3 className="mb-1.5 mt-3.5 text-[13.5px] font-semibold">When a task fails</h3>
            <p className="m-0 text-[13px] leading-normal text-[var(--k-ink-3)]">One email to <b>{ALERT_TO}</b> listing each failed task and its error. The run still finishes and the other tasks keep their results.</p>
          </div>
        </div>
      </Panel>

      {/* ── How it works ── */}
      <Panel id="how" className="scroll-mt-16" title="How it works">
        <ol className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2.5 p-0 @min-[900px]:grid-cols-5">
          {[
            ['1 · Schedule', 'Vercel Cron, 30 20 * * *', <>02:00 IST every night, set in <IdChip>web/vercel.json</IdChip>.</>],
            ['2 · Gate', 'CRON_SECRET', 'The call carries the secret; anything else gets 401.'],
            ['3 · Tasks', `${tasks.length || 'All'} in parallel`, `Each capped at ${TASK_CAP_S} s so the job always ends inside ${LIMIT_S} s.`],
            ['4 · Record', `One run + ${tasks.length ? `${numberWord(tasks.length)} task rows` : 'a row per task'}`, 'Status, seconds and the task’s numbers, kept in the Lister database.'],
            ['5 · Alert', 'Email on failure', `To ${ALERT_TO} with every failed task’s error.`],
          ].map(([cap, title, body]) => (
            <li key={cap as string} className={`${CARD} flex flex-col gap-1.5 p-3.5 text-[12.5px] leading-normal text-[var(--k-ink-3)]`}>
              <span className="k-cap">{cap}</span>
              <b className="text-[13.5px] text-[var(--k-ink)]">{title}</b>
              <span>{body}</span>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  )
}
