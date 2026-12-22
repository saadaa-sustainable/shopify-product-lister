'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ExternalLink, Search } from 'lucide-react'
import { PageHero, Panel, StatStrip, Status, StickyTabs, type StatusTone } from '@/components/kit'

type Stock = { label: string; sizes: number; inStock: number; units: number }
type TimelineEvent = {
  family: string
  href?: string
  status: string
  at: string
  pages: number
  before: string[]
  after: string[]
  reason?: string
  stock?: Stock[]
}
type Run = {
  id: string
  day: string
  mode: 'preview' | 'live'
  status: string
  startedAt: string
  finishedAt?: string
  products: number
  families: number
  changed: number
  sheetStatus?: string
  error?: string
  events: TimelineEvent[]
}
type Timeline = { runs: Run[]; sheetUrl: string; liveEnabled: boolean; canCheck?: boolean; hasMore: boolean }
type LoadState =
  | { phase: 'loading' }
  | { phase: 'error' }
  | { phase: 'ready'; data: Timeline }

const dateAndTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
})
const num = new Intl.NumberFormat('en-IN')
const rowStyle = 'rounded-[16px] border border-[var(--k-line-2)] bg-[var(--k-paper)]'
const statuses: Record<string, { label: string; tone: StatusTone }> = {
  ok: { label: 'Complete', tone: 'ok' },
  completed: { label: 'Complete', tone: 'ok' },
  verified: { label: 'Verified', tone: 'ok' },
  synced: { label: 'Synced', tone: 'ok' },
  partial: { label: 'Partial', tone: 'warn' },
  conflict: { label: 'Conflict', tone: 'warn' },
  failed: { label: 'Failed', tone: 'bad' },
  error: { label: 'Failed', tone: 'bad' },
  running: { label: 'Running', tone: 'muted' },
  planned: { label: 'Planned', tone: 'muted' },
  pending: { label: 'Pending', tone: 'muted' },
  preview: { label: 'Preview', tone: 'muted' },
  skipped: { label: 'Skipped', tone: 'muted' },
  unchanged: { label: 'Unchanged', tone: 'muted' },
}

async function fetchTimeline(signal: AbortSignal, before?: string): Promise<Timeline> {
  const url = before ? `/api/swatch-order?${new URLSearchParams({ before })}` : '/api/swatch-order'
  const response = await fetch(url, { cache: 'no-store', signal })
  if (!response.ok) throw new Error('Timeline request failed')
  const data = await response.json() as Timeline
  if (!Array.isArray(data.runs)) throw new Error('Timeline response is incomplete')
  return data
}

function stamp(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : `${dateAndTime.format(date)} IST`
}

function safeLink(raw: string | undefined, kind: 'sheet' | 'product') {
  if (!raw) return null
  try {
    const url = new URL(raw, kind === 'product' ? 'https://saadaa.in' : undefined)
    if (url.protocol !== 'https:') return null
    if (kind === 'sheet') return url.hostname === 'docs.google.com' && url.pathname.startsWith('/spreadsheets/') ? url.href : null
    const storefront = ['saadaa.in', 'www.saadaa.in'].includes(url.hostname) && url.pathname.startsWith('/products/')
    const admin = url.hostname === 'admin.shopify.com' && url.pathname.startsWith('/store/saadaa-design/products/')
    return storefront || admin ? url.href : null
  } catch {
    return null
  }
}

function RunState({ value }: { value: string }) {
  const status = statuses[value.toLowerCase()]
  return <Status tone={status?.tone ?? 'muted'}>{status?.label ?? value.replaceAll('_', ' ')}</Status>
}

function OrderList({ order, previous }: { order: string[]; previous?: string[] }) {
  if (!order.length) return <p className="k-ps m-0 py-1">No order recorded.</p>
  const priorPositions = new Map<string, number[]>()
  previous?.forEach((label, index) => {
    const positions = priorPositions.get(label) ?? []
    positions.push(index)
    priorPositions.set(label, positions)
  })
  return (
    <ol className="m-0 list-none p-0">
      {order.map((label, index) => {
        const prior = priorPositions.get(label)?.shift()
        const moved = prior !== undefined && prior !== index
        const MoveIcon = prior !== undefined && prior > index ? ArrowUp : ArrowDown

        return (
          <li
            key={`${index}-${label}`}
            className="flex min-w-0 items-center gap-2 border-b border-[var(--k-line-2)] py-2 text-[13px] last:border-0"
          >
            <span className="k-cap w-6 shrink-0 text-right tabular-nums">{String(index + 1).padStart(2, '0')}</span>
            <span className={`min-w-0 flex-1 break-words ${moved ? 'font-semibold' : ''}`}>{label}</span>
            {moved && (
              <span className="k-cap inline-flex shrink-0 items-center gap-1">
                <MoveIcon size={13} aria-hidden="true" />
                <span>from {prior + 1}</span>
              </span>
            )}
            {previous && prior === undefined && <span className="k-cap shrink-0">New position</span>}
          </li>
        )
      })}
    </ol>
  )
}

function Change({ event, preview }: { event: TimelineEvent; preview: boolean }) {
  const href = safeLink(event.href, 'product')
  const verified = ['verified', 'ok', 'completed', 'applied'].includes(event.status.toLowerCase())
  return (
    <details className={`${rowStyle} group`}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 focus-visible:outline-offset-[-2px] sm:px-4 [&::-webkit-details-marker]:hidden">
        <ChevronDown className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" size={16} aria-hidden="true" />
        <span className="min-w-0 flex-1 break-words font-semibold">{event.family}</span>
        <span className="k-ps">{num.format(event.pages)} {event.pages === 1 ? 'page' : 'pages'}</span>
        <RunState value={event.status} />
      </summary>
      <div className="flex flex-col gap-3 border-t border-[var(--k-line-2)] p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <time className="k-ps" dateTime={event.at}>{stamp(event.at)}</time>
          {href && (
            <a className="k-btn" href={href} target="_blank" rel="noreferrer">
              Open product <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </div>
        {event.reason && <p className="k-ps m-0 break-words">{event.reason}</p>}
        {(event.before.length > 0 || event.after.length > 0) && (
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <section className="min-w-0 rounded-[12px] border border-[var(--k-line-2)] p-3">
              <h4 className="k-cap m-0">Before</h4>
              <OrderList order={event.before} />
            </section>
            <section className="min-w-0 rounded-[12px] border border-[var(--k-line-2)] bg-[var(--k-chip-bg)] p-3">
              <h4 className="k-cap m-0">{preview || !verified ? 'Proposed order' : 'After'}</h4>
              <OrderList order={event.after} previous={event.before} />
            </section>
          </div>
        )}
        {!!event.stock?.length && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[300px] border-collapse text-left text-[13px]">
              <caption className="k-cap pb-1 text-left">Stock when ranked</caption>
              <thead>
                <tr className="border-b border-[var(--k-line-2)]">
                  <th className="py-2" scope="col">Colour</th>
                  <th className="py-2" scope="col">Sizes in stock</th>
                  <th className="py-2 text-right" scope="col">Sellable units</th>
                </tr>
              </thead>
              <tbody>
                {event.stock.map((stock, index) => (
                  <tr key={`${index}-${stock.label}`} className="border-b border-[var(--k-line-2)] last:border-0">
                    <th className="py-2 font-normal" scope="row">{stock.label}</th>
                    <td className="py-2 tabular-nums">{num.format(stock.inStock)} / {num.format(stock.sizes)}</td>
                    <td className="py-2 text-right tabular-nums">{num.format(stock.units)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </details>
  )
}

function TimelineRun({ run, events, open }: { run: Run; events: TimelineEvent[]; open: boolean }) {
  return (
    <details className={`${rowStyle} group/run`} open={open}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 p-3 focus-visible:outline-offset-[-2px] sm:p-4 [&::-webkit-details-marker]:hidden">
        <ChevronDown className="shrink-0 transition-transform group-open/run:rotate-180 motion-reduce:transition-none" size={17} aria-hidden="true" />
        <time className="min-w-0 flex-1 font-semibold" dateTime={run.startedAt}>{stamp(run.startedAt)}</time>
        <span className="k-ps">{run.mode === 'preview' ? 'Preview' : 'Live'}</span>
        <RunState value={run.status} />
      </summary>
      <div className="flex flex-col gap-3 border-t border-[var(--k-line-2)] p-3 sm:p-4">
        <ul className="k-ps m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
          <li><b>{num.format(run.products)}</b> pages checked</li>
          <li><b>{num.format(run.families)}</b> colour families checked</li>
          <li><b>{num.format(run.changed)}</b> {run.mode === 'preview' ? 'proposed page updates' : 'pages updated'}</li>
          {run.finishedAt && <li>Finished <time dateTime={run.finishedAt}>{stamp(run.finishedAt)}</time></li>}
          {run.sheetStatus && <li className="flex items-center gap-1.5">Checklist <RunState value={run.sheetStatus} /></li>}
        </ul>
        {run.error && <p className="m-0 break-words text-sm text-[var(--k-rust)]">{run.error}</p>}
        {events.map((event, index) => <Change key={`${event.family}-${event.at}-${index}`} event={event} preview={run.mode === 'preview'} />)}
        {!run.events.length && <p className="k-ps m-0">{run.status === 'running' ? 'Family changes will appear as the run progresses.' : 'No swatch changes recorded for this run.'}</p>}
      </div>
    </details>
  )
}

export default function SwatchOrderPage() {
  const [load, setLoad] = useState<LoadState>({ phase: 'loading' })
  const [refresh, setRefresh] = useState(0)
  const [filter, setFilter] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkResult, setCheckResult] = useState('')
  async function runPreviewCheck() {
    if (checking) return
    setChecking(true)
    setCheckResult('')
    try {
      const res = await fetch('/api/swatch-order?check=1', { cache: 'no-store' })
      const result = await res.json()
      if (res.ok && result.status === 'checked' && result.liveEnabled === false) {
        setCheckResult(`Checked ${result.families} colour families. ${result.planned} page updates proposed, ${result.skipped} families skipped. No Shopify changes made.`)
      } else {
        setCheckResult(result.stage ? `Stock check failed at: ${result.stage}. No Shopify changes made.` : 'Preview check is unavailable.')
      }
    } catch {
      setCheckResult('Preview check is unavailable.')
    } finally {
      setChecking(false)
    }
  }
  const [olderState, setOlderState] = useState<'idle' | 'loading' | 'error'>('idle')
  const olderRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchTimeline(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setLoad({ phase: 'ready', data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoad({ phase: 'error' })
      })
    return () => {
      controller.abort()
      olderRequest.current?.abort()
      olderRequest.current = null
    }
  }, [refresh])

  const data = load.phase === 'ready' ? load.data : null
  const latest = data?.runs[0]

  async function loadOlder() {
    const before = data?.runs.at(-1)?.startedAt
    if (!data?.hasMore || !before || olderRequest.current) return

    const controller = new AbortController()
    olderRequest.current = controller
    setOlderState('loading')
    try {
      const page = await fetchTimeline(controller.signal, before)
      if (controller.signal.aborted) return
      setLoad(current => {
        if (current.phase !== 'ready') return current
        const known = new Set(current.data.runs.map(run => run.id))
        const olderRuns = page.runs.filter(run => !known.has(run.id))
        return { phase: 'ready', data: {
          ...current.data,
          runs: [...current.data.runs, ...olderRuns],
          hasMore: page.hasMore && olderRuns.length > 0,
        } }
      })
      setOlderState('idle')
    } catch {
      if (!controller.signal.aborted) setOlderState('error')
    } finally {
      if (olderRequest.current === controller) olderRequest.current = null
    }
  }
  const sheet = safeLink(data?.sheetUrl, 'sheet')
  const term = filter.trim().toLocaleLowerCase()
  const matching = (data?.runs ?? []).flatMap(run => {
    const events = term ? run.events.filter(event => event.family.toLocaleLowerCase().includes(term)) : run.events
    return term && !events.length ? [] : [{ run, events }]
  })

  return (
    <div className="@container flex min-w-0 flex-col gap-[18px]">
      <PageHero
        glyph="swatch"
        title="Swatch order"
        text={<>Every day at <b>12:15 AM IST</b>, Lister checks sellable stock and ranks the swatches on linked product pages.</>}
        actions={<>
          {data && <Status tone={data.liveEnabled ? 'ok' : 'muted'}>{data.liveEnabled ? 'Shopify updates enabled' : 'Preview mode'}</Status>}
          {data?.canCheck && !data.liveEnabled && (
            <button type="button" className="k-btn" onClick={runPreviewCheck} disabled={checking}>
              {checking ? 'Checking stock…' : 'Check stock without changes'}
            </button>
          )}
          {checkResult && <p className="k-ps m-0" role="status">{checkResult}</p>}
          {sheet && <a className="k-btn" href={sheet} target="_blank" rel="noreferrer">Website Checklist <ExternalLink size={14} aria-hidden="true" /></a>}
        </>}
      />

      {latest && <StatStrip label="Latest run summary" items={[
        { value: stamp(latest.startedAt), label: 'latest run' },
        { value: num.format(latest.products), label: 'product pages checked' },
        { value: num.format(latest.families), label: 'colour families checked' },
        { value: num.format(latest.changed), label: latest.mode === 'preview' ? 'proposed page updates' : 'pages updated' },
      ]} />}

      <StickyTabs items={[{ id: 'swatch-timeline', label: 'Timeline' }, { id: 'swatch-ranking', label: 'Ranking rules' }]} />

      <Panel id="swatch-timeline" className="scroll-mt-16" title="Change timeline" glyph="log">
        {load.phase === 'loading' && <p className="k-ps" role="status">Loading swatch runs…</p>}
        {load.phase === 'error' && (
          <div className="flex flex-wrap items-center gap-3" role="alert">
            <p className="k-ps m-0">Couldn’t load the timeline.</p>
            <button className="k-btn" type="button" onClick={() => { setLoad({ phase: 'loading' }); setRefresh(value => value + 1) }}>Try again</button>
          </div>
        )}
        {data && !latest && <p className="k-ps m-0">No runs recorded yet. The first run will show here after its stock check.</p>}
        {latest && (
          <>
            <label className="mb-3 flex max-w-sm items-center gap-2 rounded-[10px] border border-[var(--k-line-2)] bg-[var(--k-paper)] px-3">
              <Search size={16} aria-hidden="true" className="shrink-0" />
              <span className="sr-only">Filter by colour family</span>
              <input className="min-w-0 flex-1 bg-transparent py-2 text-sm" type="search" placeholder="Find a colour family" value={filter} onChange={event => setFilter(event.target.value)} />
            </label>
            <div className="flex flex-col gap-3">
              {matching.map(({ run, events }, index) => <TimelineRun key={run.id} run={run} events={events} open={index === 0} />)}
              {!matching.length && <p className="k-ps m-0" role="status">{data?.hasMore ? 'No loaded changes match this family.' : 'No recorded changes match this family.'}</p>}
            </div>
            {data?.hasMore && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className="k-btn" type="button" disabled={olderState === 'loading'} onClick={() => void loadOlder()}>
                  {olderState === 'loading' ? 'Loading older runs…' : 'Load older runs'}
                </button>
                {olderState === 'error' && <p className="k-ps m-0" role="alert">Couldn’t load older runs. Try again.</p>}
              </div>
            )}
          </>
        )}
      </Panel>

      <Panel id="swatch-ranking" className="scroll-mt-16" title="Ranking rules" glyph="swatch">
        <ol className="m-0 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          <li><b>All sizes in stock</b> come first, ranked by sellable units.</li>
          <li><b>At least half of sizes in stock</b> come next, ranked by sellable units.</li>
          <li><b>Fewer than half of sizes in stock</b> come last and keep their relative order.</li>
        </ol>
        <p className="k-ps mb-0 mt-3">Ties keep the existing order. Each family’s linked pages use the same saved order, so switching colours keeps swatches in place.</p>
      </Panel>
    </div>
  )
}
