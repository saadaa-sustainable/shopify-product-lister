'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, Loader2, RotateCcw, Tag, TriangleAlert, X } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { Status } from '@/components/kit'
import { codeVerdict, type CodeState, type DiscontinueAction, type PlanProduct, type SheetMatch, type SheetState } from '@/lib/discontinue'
import type { SheetReport } from '@/lib/discontinue-data'

/** What a Discontinue / Revert button asks for; the server works out the products. */
export type DiscontinueRequest =
  | { action: DiscontinueAction; level: 'code'; code: string; label: string }
  | { action: DiscontinueAction; level: 'colour'; code: string; productId: string; label: string }
  | { action: 'discontinue'; level: 'sheet' }

interface Plan extends Partial<SheetReport> {
  action?: DiscontinueAction
  tag: string
  /** Code and colour level: the colours looked at. The sheet level sends toTag and untag instead. */
  products?: PlanProduct[]
  writes: number
  toTag?: { id: string }[]
}
interface Result extends Plan { written: number; tagged?: number; untagged?: number; errors: string[]; states: Record<string, CodeState> }

/** A failure with no message of its own (the platform answered, not the route), said in plain words. */
const plainFailure = (status: number) =>
  status === 504 || status === 502 || status === 503
    ? 'The server stopped before it finished. Check again: the list shows what is still left, and anything already tagged is skipped.'
    : status === 401 ? 'You are signed out. Sign in again, then check again.'
    : `The server answered with an error (${status}). Check again.`

async function post<T>(body: object): Promise<T> {
  const res = await fetch('/api/product-master/discontinue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? plainFailure(res.status))
  return json as T
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const statusWord = (s: string | null) => (s === 'ACTIVE' ? 'Active' : s === 'DRAFT' ? 'Draft' : s === 'ARCHIVED' ? 'Archived' : 'Not in Shopify')

/** Card / row badge: nothing while no colour is discontinued. */
export function DiscontinueBadge({ state }: { state?: CodeState }) {
  const verdict = codeVerdict(state)
  if (verdict === 'none' || !state) return null
  return verdict === 'all'
    ? <Status tone="bad">Discontinued</Status>
    : <Status tone="warn">{state.discontinued} of {state.total} discontinued</Status>
}

/** The small button on cards, rows and colours. Revert is quieter than Discontinue on purpose. */
export function DiscontinueButton({ action, onClick, children }: { action: DiscontinueAction; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="mh-dbtn" data-action={action}>
      {action === 'revert' ? <RotateCcw size={12} aria-hidden /> : <Tag size={12} aria-hidden />}
      {children}
    </button>
  )
}

function Shell({ label, heading, onClose, children, footer, wide }: { label: string; heading: ReactNode; onClose: () => void; children: ReactNode; footer: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div data-modal-overlay className="fixed inset-0 z-[600] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label={label}
        className={`flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-[22px] border border-[var(--k-line)] bg-[var(--k-paper)] text-[var(--k-ink)] shadow-xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
        <div className="flex items-start justify-between gap-3 border-b border-[var(--k-line-2)] bg-[var(--k-cream-2)] px-5 py-4">
          <div className="min-w-0">{heading}</div>
          <button type="button" onClick={onClose} className="k-icon-btn" aria-label="Close"><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--k-line-2)] px-5 py-3">{footer}</div>
      </div>
    </div>
  )
}

const SHEET_STATES: { key: SheetState; label: string }[] = [
  { key: 'to-tag', label: 'to tag' },
  { key: 'to-untag', label: 'tag comes off' },
  { key: 'tagged', label: 'already tagged' },
  { key: 'not-approved', label: 'awaiting approval' },
  { key: 'not-found', label: 'not in Shopify' },
]
const SHEET_TITLE: Record<SheetState, string> = {
  'to-tag': 'Approved, will be tagged',
  'to-untag': 'Final approval not ticked, yet tagged in Shopify: the tag comes off',
  tagged: 'Approved and tagged in Shopify',
  'not-approved': 'Final approval not ticked on the sheet, so not tagged',
  'not-found': 'No Shopify product has this colour code',
}

/** The Production Sheet list, one row per style code, each colour a chip in its state. */
function SheetList({ matches, extras }: { matches: SheetMatch[]; extras: NonNullable<Plan['extras']> }) {
  const [only, setOnly] = useState<SheetState | null>(null)
  const counts = useMemo(() => {
    const c: Record<SheetState, number> = { 'to-tag': 0, 'to-untag': 0, tagged: 0, 'not-approved': 0, 'not-found': 0 }
    for (const m of matches) c[m.state] += 1
    return c
  }, [matches])
  const groups = useMemo(() => {
    const by = new Map<string, SheetMatch[]>()
    for (const m of matches) if (!only || m.state === only) by.set(m.code, [...(by.get(m.code) ?? []), m])
    return [...by]
  }, [matches, only])

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="Show lines by state">
        {SHEET_STATES.map((s, i) => (
          <button key={s.key} type="button" aria-pressed={only === s.key} onClick={() => setOnly(only === s.key ? null : s.key)}
            className={`mh-dtile${i === SHEET_STATES.length - 1 ? ' col-span-2 sm:col-span-1' : ''}`} data-state={s.key}>
            <span className="text-[22px] font-semibold leading-none tabular-nums">{counts[s.key]}</span>
            <span className="text-[12px] text-[var(--k-mute)]">{s.label}</span>
          </button>
        ))}
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--k-line-4)] p-0">
        {groups.map(([code, rows]) => (
          <li key={code} className="grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[92px_minmax(0,1fr)_minmax(0,1.3fr)] sm:items-start">
            <code className="k-id justify-self-start">{code}</code>
            <div className="min-w-0">
              <p className="m-0 truncate text-[13px] font-semibold" title={rows[0].name}>{rows[0].name || code}</p>
              <p className="m-0 text-[12px] text-[var(--k-mute)]">{rows[0].type === 'product' ? 'Whole product' : 'Colours only'}{rows[0].reason ? ` · ${rows[0].reason}` : ''}</p>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap gap-1">
                {rows.map(m => (
                  <span key={m.variantCode} className="mh-dchip" data-state={m.state}
                    title={`${m.variantCode}${m.colour ? ` · ${m.colour}` : ''} — ${SHEET_TITLE[m.state]}${m.products[0] ? ` (${m.products[0].title})` : ''}`}>
                    {m.state === 'tagged' && <Check size={10} aria-hidden />}
                    {m.state === 'to-untag' && <X size={10} aria-hidden />}
                    {m.variantCode.startsWith(code) && m.variantCode.length > code.length ? m.variantCode.slice(code.length) : m.variantCode}
                  </span>
                ))}
              </div>
              {!only && extras[code]?.length > 0 && (
                <p className="m-0 text-[12px] text-[var(--k-mute)]">
                  {plural(extras[code].length, 'more colour')} in Shopify not on the sheet, so never tagged from here.
                </p>
              )}
            </div>
          </li>
        ))}
        {groups.length === 0 && <li className="py-6 text-center text-[12px] text-[var(--k-mute)]">No lines in this state.</li>}
      </ul>
    </div>
  )
}

type Untag = NonNullable<Plan['untag']>
const UNTAG_WHY: { key: Untag[number]['why']; label: string }[] = [
  { key: 'not-approved', label: 'On the sheet, Final Approval not ticked' },
  { key: 'not-on-sheet', label: 'Not on the sheet' },
]

/** "Women Black Cotton Top" + "Women Grey Cotton Top" → "Women Cotton Top": the words every colour's title shares. */
function sharedName(titles: string[]): string {
  if (titles.length === 1) return titles[0]
  const words = titles.map(t => t.split(/\s+/))
  const short = Math.min(...words.map(w => w.length))
  let head = 0
  while (head < short && words.every(w => w[head] === words[0][head])) head += 1
  let tail = 0
  while (tail < short - head && words.every(w => w[w.length - 1 - tail] === words[0][words[0].length - 1 - tail])) tail += 1
  return [...words[0].slice(0, head), ...words[0].slice(words[0].length - tail)].join(' ') || titles[0]
}

/** Tagged in Shopify with no approved line behind it: one row per style code, one chip per colour losing the tag. */
function UntagList({ untag }: { untag: Untag }) {
  const groups = useMemo(() => UNTAG_WHY.map(w => {
    const by = new Map<string, Untag>()
    for (const p of untag) if (p.why === w.key) by.set(p.code, [...(by.get(p.code) ?? []), p])
    return { ...w, count: untag.filter(p => p.why === w.key).length, codes: [...by].sort((a, b) => a[0].localeCompare(b[0])) }
  }).filter(g => g.count > 0), [untag])
  const shade = (p: Untag[number]) => { const sku = p.colorSkus.find(c => c.startsWith(p.code)) ?? p.colorSkus[0] ?? ''; return sku.startsWith(p.code) && sku.length > p.code.length ? sku.slice(p.code.length) : sku || '?' }
  return (
    <section aria-label="Products losing the tag" className="flex flex-col gap-3">
      {groups.map(g => (
        <div key={g.key}>
          <h3 className="m-0 flex items-baseline justify-between gap-3 border-b border-[var(--k-line-2)] pb-1.5 text-[13px] font-semibold">
            <span>{g.label}</span>
            <span className="flex-none font-normal text-[var(--k-mute)]">tag comes off {plural(g.count, 'product')}</span>
          </h3>
          <ul className="m-0 flex list-none flex-col divide-y divide-[var(--k-line-4)] p-0">
            {g.codes.map(([code, list]) => {
              const idle = list.filter(p => p.status !== 'ACTIVE').length
              return (
                <li key={code} className="grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[92px_minmax(0,1fr)_minmax(0,1.3fr)] sm:items-start">
                  <code className="k-id justify-self-start">{code || 'No code'}</code>
                  <div className="min-w-0">
                    <p className="m-0 truncate text-[13px] font-semibold" title={sharedName(list.map(p => p.title))}>{sharedName(list.map(p => p.title))}</p>
                    <p className="m-0 text-[12px] text-[var(--k-mute)]">{plural(list.length, 'colour')}{idle ? ` · ${idle} not live` : ''}</p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {list.map(p => (
                      <span key={p.id} className="mh-dchip" data-state="to-untag" title={`${p.title} · ${statusWord(p.status)}`}>{shade(p)}</span>
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </section>
  )
}

interface DialogProps {
  request: DiscontinueRequest
  onClose: () => void
  /** Fresh board state of the style codes just written. */
  onDone: (states: Record<string, CodeState>) => void
}

/**
 * Confirm popup for every Discontinue / Revert. It first asks the server for
 * the exact list (a dry run — nothing is written), shows it, and only the
 * button here writes to Shopify. The write is refused if the list changed.
 */
export function DiscontinueDialog({ request, onClose, onDone }: DialogProps) {
  const toast = useToast()
  const [plan, setPlan] = useState<Plan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<Result | null>(null)
  const sheet = request.level === 'sheet'
  const revert = request.action === 'revert'

  const load = useCallback(() => {
    setPlan(null); setError(null); setFailed(null)
    post<Plan>({ ...request, dryRun: true }).then(setPlan).catch(e => setError(e instanceof Error ? e.message : String(e)))
  }, [request])
  useEffect(load, [load])

  const run = async () => {
    if (!plan) return
    setBusy(true)
    try {
      const res = await post<Result>({ ...request, expect: plan.writes })
      onDone(res.states)
      if (res.errors.length) { setFailed(res); return }
      toast.show(sheet
        ? `${[res.tagged ? `${plural(res.tagged, 'product')} tagged` : '', res.untagged ? `${plural(res.untagged, 'product')} untagged` : ''].filter(Boolean).join(', ')}.`
        : revert
        ? `Tag removed from ${plural(res.written, 'product')}. Back in the range.`
        : `${plural(res.written, 'product')} tagged ${res.tag}.`, { tone: 'success' })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const heading = (
    <>
      <span className="k-cap">{sheet ? 'Production Sheet' : revert ? 'Revert' : 'Discontinue'}</span>
      <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-[18px] font-semibold leading-tight">
        {sheet ? 'DISCONTINUE tab' : <><code className="k-id">{request.code}</code><span className="min-w-0">{request.label}</span></>}
      </p>
    </>
  )

  const adds = plan?.toTag?.length ?? 0
  const removes = plan?.untag?.length ?? 0
  const stopped = sheet ? plan?.stop ?? null : null
  const close = <button type="button" className="k-btn" onClick={onClose} autoFocus>{plan && plan.writes === 0 && !failed ? 'Close' : 'Cancel'}</button>
  const footer = failed ? <button type="button" className="k-btn" onClick={onClose}>Close</button> : (
    <>
      {close}
      {plan && plan.writes > 0 && !stopped && (
        <button type="button" className="k-btn k-btn--k" onClick={run} disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : revert || (sheet && !adds) ? <RotateCcw size={14} aria-hidden /> : <Tag size={14} aria-hidden />}
          {busy ? 'Writing to Shopify…'
            : sheet ? (adds && removes ? `Tag ${adds}, untag ${removes}` : adds ? `Tag ${plural(adds, 'product')}` : `Remove tag from ${plural(removes, 'product')}`)
            : revert ? `Remove tag from ${plural(plan.writes, 'product')}` : `Tag ${plural(plan.writes, 'product')}`}
        </button>
      )}
    </>
  )

  const skipped = plan ? (plan.products?.length ?? 0) - plan.writes : 0
  return (
    <Shell label={sheet ? 'Production Sheet discontinue list' : `${revert ? 'Revert' : 'Discontinue'} ${request.code}`} heading={heading} onClose={busy ? () => {} : onClose} footer={footer} wide={sheet}>
      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-[14px] border border-[var(--error-mid)]/40 bg-[var(--error-bg)] px-4 py-3 text-[13px] text-[var(--error-text)]">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{error}</span>
          <button type="button" className="font-semibold underline" onClick={load}>Check again</button>
        </div>
      )}
      {!plan && !error && (
        <p className="flex items-center justify-center gap-2 py-10 text-[12px] text-[var(--k-mute)]">
          <Loader2 size={14} className="animate-spin" aria-hidden /> {sheet ? 'Reading the sheet and Shopify…' : 'Checking Shopify…'}
        </p>
      )}

      {failed && (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-[15px] font-semibold">{failed.written} of {plural(failed.writes, 'product')} written. Shopify refused the rest:</p>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] text-[var(--k-rust)]">
            {failed.errors.slice(0, 12).map(e => <li key={e} className="break-words">{e}</li>)}
          </ul>
        </div>
      )}

      {plan && !error && !failed && (
        <div className="flex flex-col gap-3.5">
          {stopped && (
            <div role="alert" className="flex items-start gap-2.5 rounded-[14px] border border-[var(--error-mid)]/40 bg-[var(--error-bg)] px-4 py-3 text-[13px] text-[var(--error-text)]">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{stopped}</span>
            </div>
          )}
          <p className="m-0 text-[15px] font-semibold leading-snug">
            {plan.writes === 0
              ? sheet ? 'Shopify already matches the sheet. Nothing to change.'
                : revert ? 'None of these carry the tag. Nothing to revert.' : 'Already discontinued. Nothing to change.'
              : sheet
                ? <>{stopped ? 'Would make' : 'Makes'} the Shopify tag <code className="k-id">{plan.tag}</code> match the approved lines: {[adds ? `added to ${plural(adds, 'product')}` : '', removes ? `removed from ${plural(removes, 'product')}` : ''].filter(Boolean).join(', ')}.</>
                : <>{revert ? 'Removes' : 'Adds'} the Shopify tag <code className="k-id">{plan.tag}</code> {revert ? 'from' : 'to'} {plural(plan.writes, 'product')}.</>}
          </p>
          {sheet && plan.matches
            ? <>
                {removes > 0 && <UntagList untag={plan.untag!} />}
                <h3 className="m-0 mt-1 text-[13px] font-semibold">The sheet, line by line</h3>
                <SheetList matches={plan.matches} extras={plan.extras ?? {}} />
              </>
            : plan.writes > 0 && plan.products && (
              <ul className="m-0 flex max-h-[38dvh] list-none flex-col divide-y divide-[var(--k-line-4)] overflow-y-auto rounded-[14px] border border-[var(--k-line-2)] p-0">
                {plan.products.filter(p => p.write).map(p => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate" title={p.title}>{p.title}</span>
                    <span className="flex-none text-[12px] text-[var(--k-mute)]">{statusWord(p.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          <p className="m-0 text-[12px] text-[var(--k-mute)]">
            {!sheet && plan.writes > 0 && skipped > 0 && `${plural(skipped, 'other colour')} ${revert ? (skipped === 1 ? 'is not tagged and stays' : 'are not tagged and stay') : (skipped === 1 ? 'is already tagged and stays' : 'are already tagged and stay')} as ${skipped === 1 ? 'it is' : 'they are'}. `}
            {sheet && (plan.excluded?.length ?? 0) > 0 && `${plural(plan.excluded!.length, 'Pick Any bundle or A/B copy', 'Pick Any bundles and A/B copies')} left as ${plan.excluded!.length === 1 ? 'it is' : 'they are'}: the sheet never writes those. `}
            {sheet && 'Only lines with Final Approval ticked stay tagged; the same check runs every night. '}
            The tag only marks a product. Nothing is hidden, unpublished or repriced.
          </p>
        </div>
      )}
    </Shell>
  )
}
