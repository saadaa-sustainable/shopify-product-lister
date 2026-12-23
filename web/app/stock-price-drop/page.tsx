'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, ExternalLink, Search, X } from 'lucide-react'
import { PageHero, Panel, StatStrip, Status, StickyTabs, type StatusTone } from '@/components/kit'
import { foldQuery, foldText, matchesFolded } from '@/lib/search/fuzzy'

type Action = 'cut' | 'restore' | 'keep' | 'hand-edited'
type Row = { code: string; productId: string; title: string; handle: string; units: number; median: number; ratio: number; colours: number; sizes?: number; sizesInStock?: number; sold90?: number; action: Action; from: number; to: number; note?: string; off?: number; styleDoh?: number | null }
type LeftOut = { code: string; productId: string; title: string; handle: string; units: number; price: number; reason: string; products?: number }
type Plan = { builtAt: string; styles: number; checked: number; cut: number; restore: number; keep: number; flagged: number; matched?: number; rows: Row[]; leftOut?: LeftOut[] }
type Result = { productId: string; ok: boolean; error?: string }
type HistRow = { productId: string; code: string; title: string; handle?: string; action: Action; from: number; to: number; ok: boolean; error?: string }
type HistEvent =
  | { kind: 'plan'; at: string; by: string; styles: number; cut: number; restore: number; keep: number; flagged: number }
  | { kind: 'apply'; at: string; by: string; ok: number; failed: number; rows: HistRow[] }
  | { kind: 'mode'; at: string; by: string; mode: 'preview' | 'auto' }
type Data = { mode: 'preview' | 'auto'; plan: Plan | null; lastApply: { at: string; by: string; ok: number; failed: number; results: Result[] } | null; history: HistEvent[]; sheet: string | null; sheetUrl: string; canApply: boolean }
type Picked = { productId: string; title: string; code: string; handle?: string }

const num = new Intl.NumberFormat('en-IN')
const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
const clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })
const dayName = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const stamp = (iso?: string) => (iso ? `${when.format(new Date(iso))} IST` : '—')
const rs = (n: number) => `₹${num.format(n)}`
const ACT: Record<Action, { label: string; tone: StatusTone }> = {
  cut: { label: 'Price cut', tone: 'warn' },
  restore: { label: 'Back to full price', tone: 'ok' },
  keep: { label: 'Stays cut', tone: 'muted' },
  'hand-edited': { label: 'Left as is', tone: 'bad' },
}
/** plans saved before 23 Dec 2026 have no `off`: they were always ₹100 */
const actLabel = (r: { action: Action; from: number; to: number; off?: number }) =>
  r.action === 'cut' ? `${rs(r.off ?? r.from - r.to)} off` : r.action === 'keep' ? `Stays ${rs(r.off ?? 100)} off` : ACT[r.action].label
type Filter = 'all' | Action | 'failed'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'cut', label: 'Price cut' }, { id: 'restore', label: 'Back to full' },
  { id: 'keep', label: 'Stays off' }, { id: 'hand-edited', label: 'Left as is' }, { id: 'failed', label: 'Failed' },
]
type Sort = 'over' | 'units' | 'code'
const SORTS: { id: Sort; label: string }[] = [{ id: 'over', label: 'Most overstocked' }, { id: 'units', label: 'Most units' }, { id: 'code', label: 'Style code' }]
const short = (t: string) => t.replace(/^(Women|Men|Unisex)\s+/i, '')
/** unisex styles (SU…) list one colour as Men, Women and Unisex products: keep the gender so the rows can be told apart */
const name = (r: { code: string; title: string }) => (/^SU/.test(r.code) ? r.title : short(r.title))
/** US/UK and common colour spellings search alike (gray = grey, offwhite = off white) */
const sameColour = (s: string) => s.replace(/\bgr[ae]y\b/gi, 'grey').replace(/\boff-?white\b/gi, 'off white').replace(/\bcolor\b/gi, 'colour')
const hay = (r: { code: string; title: string }) => foldText(sameColour(`${r.code} ${r.title}`))

export default function StockPriceDropPage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'rebuild' | 'apply' | 'mode'>('')
  const [msg, setMsg] = useState('')
  const [tab, setTab] = useState<'plan' | 'history'>('plan')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('over')
  const [open, setOpen] = useState<Picked | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/stock-price-drop', { cache: 'no-store' })
      if (!r.ok) throw new Error()
      const j = await r.json() as Data
      setData({ ...j, history: j.history ?? [] }); setError('')
    } catch { setError('Couldn’t load the stock price drop plan.') }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  async function post(action: 'rebuild' | 'apply' | 'mode', extra: Record<string, string> = {}) {
    setBusy(action); setMsg('')
    try {
      const r = await fetch('/api/stock-price-drop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) })
      const j = await r.json().catch(() => ({})) as { error?: string; applied?: number; failed?: number }
      if (!r.ok) throw new Error(j.error || 'Request failed')
      if (action === 'apply') setMsg(`${j.applied ?? 0} products updated${j.failed ? `, ${j.failed} failed` : ''}. Logged in the change log. Home and Shop All cards follow in about a minute.`)
      if (action === 'rebuild') setMsg('Plan rebuilt from live stock.')
      await load()
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Request failed') }
    setBusy('')
  }

  const plan = data?.plan
  const history = useMemo(() => data?.history ?? [], [data])
  const pending = (plan?.cut ?? 0) + (plan?.restore ?? 0)
  const status = useMemo(() => new Map((data?.lastApply?.results ?? []).map(r => [r.productId, r])), [data])
  const failedIds = useMemo(() => new Set((data?.lastApply?.results ?? []).filter(r => !r.ok).map(r => r.productId)), [data])
  const terms = useMemo(() => foldQuery(sameColour(q)), [q])
  const narrowed = terms.length > 0 || filter !== 'all'

  const passPlan = useCallback((r: Row) =>
    (!terms.length || matchesFolded(hay(r), terms)) &&
    (filter === 'all' || (filter === 'failed' ? failedIds.has(r.productId) : r.action === filter)), [terms, filter, failedIds])
  const passHist = useCallback((r: HistRow) =>
    (!terms.length || matchesFolded(hay(r), terms)) &&
    (filter === 'all' || (filter === 'failed' ? !r.ok : r.action === filter)), [terms, filter])

  /** chip counts follow the search box, so each chip says how many colours it would show */
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, cut: 0, restore: 0, keep: 0, 'hand-edited': 0, failed: 0 }
    const add = (a: Action, failed: boolean) => { c.all++; c[a]++; if (failed) c.failed++ }
    if (tab === 'plan') {
      for (const r of plan?.rows ?? []) if (!terms.length || matchesFolded(hay(r), terms)) add(r.action, failedIds.has(r.productId))
    } else {
      for (const e of history) if (e.kind === 'apply') for (const r of e.rows) if (!terms.length || matchesFolded(hay(r), terms)) add(r.action, !r.ok)
    }
    return c
  }, [tab, plan, history, terms, failedIds])

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const r of (plan?.rows ?? []).filter(passPlan)) { if (!m.has(r.code)) m.set(r.code, []); m.get(r.code)!.push(r) }
    const top = (rows: Row[]) => Math.max(...rows.map(r => (sort === 'units' ? r.units : r.ratio)))
    return [...m.entries()].sort(([a, ra], [b, rb]) => (sort === 'code' ? a.localeCompare(b) : top(rb) - top(ra)))
  }, [plan, passPlan, sort])
  const shownColours = groups.reduce((n, [, r]) => n + r.length, 0)
  const leftOut = useMemo(() => (plan?.leftOut ?? []).filter(r => !terms.length || matchesFolded(hay(r), terms)), [plan, terms])
  const leftOutGroups = useMemo(() => {
    const m = new Map<string, LeftOut[]>()
    for (const r of leftOut) { const k = /^Style has/.test(r.reason) ? 'Under 50 days of stock' : r.reason; if (!m.has(k)) m.set(k, []); m.get(k)!.push(r) }
    return [...m.entries()]
  }, [leftOut])

  const days = useMemo(() => {
    const evs = history
      .map(e => (e.kind === 'apply' ? { ...e, rows: e.rows.filter(passHist) } : e))
      .filter(e => (e.kind === 'apply' ? e.rows.length > 0 : !narrowed))
    const m = new Map<string, HistEvent[]>()
    for (const e of evs) { const d = dayName.format(new Date(e.at)); if (!m.has(d)) m.set(d, []); m.get(d)!.push(e) }
    return [...m.entries()]
  }, [history, passHist, narrowed])

  /** one colour, end to end: every applied price change, newest first */
  const timeline = useMemo(() => {
    if (!open) return []
    const out: { at: string; text: string; by: string; tone: StatusTone; error?: string }[] = []
    for (const e of history) {
      if (e.kind !== 'apply') continue
      const r = e.rows.find(x => x.productId === open.productId)
      if (!r) continue
      const text = !r.ok ? `Not changed (${rs(r.from)} → ${rs(r.to)})` : r.action === 'restore' ? `Back to ${rs(r.to)}` : `${rs(r.from)} → ${rs(r.to)}`
      out.push({ at: e.at, text, by: e.by, tone: !r.ok ? 'bad' : r.action === 'restore' ? 'ok' : 'warn', error: r.error })
    }
    return out
  }, [open, history])
  const openRow = plan?.rows.find(r => r.productId === open?.productId)
  const openLeft = plan?.leftOut?.find(r => r.productId === open?.productId)
  const openHandle = open?.handle || openRow?.handle

  function confirmApply() {
    if (!plan || !pending) return
    if (window.confirm(`This changes live prices on saadaa.in: ${plan.cut} products get a price cut (₹100 off, or down to ₹999) and ${plan.restore} go back to full price. The plan is rebuilt from live stock first. Continue?`)) post('apply')
  }
  function toggleMode() {
    if (!data) return
    const next = data.mode === 'auto' ? 'preview' : 'auto'
    const text = next === 'auto' ? 'Switch to automatic? From the next daily run, prices change on their own every day at 2:30 AM IST.' : 'Switch back to preview? The daily run will only build the list; prices change when someone presses Apply.'
    if (window.confirm(text)) post('mode', { mode: next })
  }
  const applies = history.filter(e => e.kind === 'apply').length
  const pick = (r: Picked) => setOpen({ productId: r.productId, title: r.title, code: r.code, handle: r.handle })

  return (
    <div className="space-y-6">
      <PageHero
        glyph="tag"
        title="Stock price drop"
        text={<>Every day at <b>2:30 AM IST</b>, the top 2 colours of each style that have high inventory (1.5× the style’s typical colour, 20+ units), every size in stock and low sales in the last 90 days get <b>₹100 off</b>, or <b>₹999</b> when that lands on ₹1,000–1,099. Styles under 50 days of stock, pure linen and products above ₹2,000 are left out. MRP never changes.</>}
        actions={<>
          {data && <Status tone={data.mode === 'auto' ? 'ok' : 'muted'}>{data.mode === 'auto' ? 'Automatic' : 'Preview: prices change on Apply'}</Status>}
          <button className="k-btn" type="button" disabled={!!busy} onClick={() => post('rebuild')}>{busy === 'rebuild' ? 'Rebuilding…' : 'Rebuild now'}</button>
          {data?.canApply && <button className="k-btn k-btn--k" type="button" disabled={!!busy || !pending} onClick={confirmApply}>{busy === 'apply' ? 'Applying…' : `Apply ${pending} changes`}</button>}
          {data?.canApply && <button className="k-btn" type="button" disabled={!!busy} onClick={toggleMode}>{data.mode === 'auto' ? 'Switch to preview' : 'Switch to automatic'}</button>}
          {plan && <a className="k-btn" href="/api/stock-price-drop/export" download>Excel report <Download size={13} aria-hidden="true" /></a>}
          {data && <a className="k-btn" href={data.sheetUrl} target="_blank" rel="noreferrer">Sheet <ExternalLink size={13} aria-hidden="true" /></a>}
        </>}
      />
      {msg && <p className="k-ps m-0" role="status">{msg}</p>}
      {error && <p className="k-ps m-0" role="alert">{error}</p>}
      {!data && !error && <p className="k-ps m-0" role="status">Loading…</p>}

      {plan && <StatStrip label="Latest plan" items={[
        { value: stamp(plan.builtAt), label: 'plan built' },
        { value: num.format(plan.styles), label: 'styles checked' },
        { value: num.format(plan.cut), label: 'products to cut' },
        { value: num.format(plan.restore), label: 'back to full price' },
        { value: num.format(plan.keep), label: 'staying cut' },
      ]} />}
      {data && !plan && !history.length && <Panel title="No plan yet"><p className="k-ps m-0">The first daily run builds it. Press Rebuild now to build it from live stock.</p></Panel>}

      {data && (plan || history.length > 0) && <>
        <StickyTabs label="Views" value={tab} onChange={id => setTab(id as 'plan' | 'history')} items={[
          { id: 'plan', label: 'Today’s plan', count: plan?.rows.length ?? 0 },
          { id: 'history', label: 'History', count: history.length },
        ]} />

        <div className="flex flex-col gap-3">
          <label className="k-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Search</span>
            <input type="search" className="border-0 bg-transparent p-0 shadow-none" style={{ outline: 'none' }} /* the pill shows focus (.k-search:focus-within) */ value={q} onChange={e => setQ(e.target.value)} placeholder="Search style code, colour or product (e.g. SDCP, grey pant)" />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <div className="k-seg flex-wrap" role="group" aria-label="Filter by change">
              {FILTERS.filter(f => f.id !== 'failed' || counts.failed > 0 || filter === 'failed').map(f => (
                <button key={f.id} type="button" className={filter === f.id ? 'on' : ''} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                  {f.label}<span className="tabular-nums opacity-70"> {num.format(counts[f.id])}</span>
                </button>
              ))}
            </div>
            {tab === 'plan' && <label className="ml-auto flex items-center gap-2 text-[13px]">
              <span className="k-cap">Sort</span>
              <select className="k-field h-10 py-0" value={sort} onChange={e => setSort(e.target.value as Sort)}>
                {SORTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>}
            {narrowed && <button type="button" className="k-btn" onClick={() => { setQ(''); setFilter('all') }}>Clear</button>}
          </div>
        </div>

        {tab === 'plan' && (groups.length ? (
          <Panel title={narrowed ? 'Matching styles' : 'Styles with a change'} glyph="tag" sub={`${num.format(groups.length)} styles · ${num.format(shownColours)} products · tap one for its timeline`}>
            <div className="space-y-4">
              {groups.map(([code, rows]) => (
                <section key={code} className="rounded-[16px] border border-[var(--k-line-2)] bg-[var(--k-paper)] p-3">
                  <h3 className="m-0 mb-2 flex flex-wrap items-baseline gap-2 text-[14px] font-semibold">{code}<span className="k-cap">{rows[0].colours} colours · typical {num.format(rows[0].median)} units{rows[0].styleDoh != null ? ` · ${num.format(rows[0].styleDoh)} days of stock` : ''}</span></h3>
                  <ul className="m-0 list-none p-0">
                    {rows.map(r => {
                      const res = status.get(r.productId)
                      return (
                        <li key={r.productId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--k-line-2)] py-2 text-[13px] last:border-0">
                          <button type="button" className="min-w-0 flex-[1_1_220px] break-words text-left underline-offset-2 hover:underline" onClick={() => pick(r)}>{name(r)}</button>
                          <span className="tabular-nums">{num.format(r.units)} units · {r.ratio}×{r.sizes ? ` · ${r.sizesInStock}/${r.sizes} sizes` : ''}{r.sold90 != null ? ` · ${num.format(r.sold90)} sold in 90 days` : ''}</span>
                          <span className="tabular-nums">{r.from === r.to ? rs(r.from) : <>{rs(r.from)} → <b>{rs(r.to)}</b></>}</span>
                          <Status tone={ACT[r.action].tone}>{actLabel(r)}</Status>
                          {res && <Status tone={res.ok ? 'ok' : 'bad'}>{res.ok ? 'Applied' : 'Failed'}</Status>}
                          {(r.note || res?.error) && <span className="k-ps basis-full">{r.note || res?.error}</span>}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </Panel>
        ) : plan && <Panel title="Nothing matches"><p className="k-ps m-0">No colour in today’s plan matches {q ? <>“{q}”</> : 'this filter'}.</p></Panel>)}

        {tab === 'history' && (days.length ? (
          <Panel title="Timeline" glyph="log" sub={`${num.format(applies)} price ${applies === 1 ? 'update' : 'updates'} applied · newest first`}>
            <div className="space-y-5">
              {days.map(([d, evs]) => (
                <section key={d}>
                  <h3 className="k-cap m-0 mb-2">{d}</h3>
                  <ol className="m-0 list-none space-y-2 border-l-2 border-[var(--k-line-2)] p-0 pl-4">
                    {evs.map((e, i) => (
                      <li key={e.at + i} className="relative">
                        <span className="absolute -left-[23px] top-[7px] h-3 w-3 rounded-full border-2 border-[var(--k-paper)]" style={{ background: e.kind === 'apply' ? (e.failed ? '#c0392b' : '#f3a712') : 'var(--k-line)' }} aria-hidden="true" />
                        {e.kind === 'plan' && <p className="m-0 text-[13px]"><b>{clock.format(new Date(e.at))}</b> · List built ({e.by}): {num.format(e.cut)} to cut, {num.format(e.restore)} to restore, {num.format(e.keep)} kept{e.flagged ? `, ${e.flagged} left as is` : ''}</p>}
                        {e.kind === 'mode' && <p className="m-0 text-[13px]"><b>{clock.format(new Date(e.at))}</b> · {e.by} switched to {e.mode === 'auto' ? 'automatic' : 'preview'}</p>}
                        {e.kind === 'apply' && <details className="rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-paper)] p-3" open={narrowed}>
                          <summary className="cursor-pointer text-[13px]"><b>{clock.format(new Date(e.at))}</b> · Prices changed by {e.by}: {num.format(e.rows.filter(r => r.ok && r.action === 'cut').length)} cut, {num.format(e.rows.filter(r => r.ok && r.action === 'restore').length)} restored{e.failed ? `, ${e.failed} failed` : ''}{narrowed ? ' (matching)' : ''}</summary>
                          <ul className="m-0 mt-2 list-none p-0">
                            {e.rows.map(r => (
                              <li key={r.productId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--k-line-2)] py-1.5 text-[13px] last:border-0">
                                <span className="k-cap w-14 shrink-0">{r.code}</span>
                                <button type="button" className="min-w-0 flex-[1_1_200px] break-words text-left underline-offset-2 hover:underline" onClick={() => pick(r)}>{name(r)}</button>
                                <span className="tabular-nums">{rs(r.from)} → <b>{rs(r.to)}</b></span>
                                {r.ok ? <Status tone={ACT[r.action].tone}>{actLabel(r)}</Status> : <Status tone="bad">Failed</Status>}
                                {r.error && <span className="k-ps basis-full">{r.error}</span>}
                              </li>
                            ))}
                          </ul>
                        </details>}
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          </Panel>
        ) : <Panel title={history.length ? 'Nothing matches' : 'No history yet'}><p className="k-ps m-0">{history.length ? <>No applied price change matches {q ? <>“{q}”</> : 'this filter'}.</> : 'Every list built, price change and mode switch shows here.'}</p></Panel>)}
      </>}

      {tab === 'plan' && !!leftOut.length && <Panel title="Left out" glyph="tag" sub={`${num.format(leftOut.length)} overstocked ${leftOut.length === 1 ? 'colour keeps' : 'colours keep'} full price`}>
        <div className="space-y-4">
          {leftOutGroups.map(([group, rows]) => (
            <details key={group} className="rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-paper)] p-3" open={terms.length > 0}>
              <summary className="cursor-pointer text-[13px]"><b>{group}</b> · {num.format(rows.length)}</summary>
              <ul className="m-0 mt-2 list-none p-0">
                {rows.map(r => (
                  <li key={r.productId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--k-line-2)] py-1.5 text-[13px] last:border-0">
                    <span className="k-cap w-14 shrink-0">{r.code}</span>
                    <button type="button" className="min-w-0 flex-[1_1_200px] break-words text-left underline-offset-2 hover:underline" onClick={() => pick(r)}>{name(r)}</button>
                    <span className="tabular-nums">{num.format(r.units)} units · {rs(r.price)}{r.products ? ` · on ${r.products} products` : ''}</span>
                    {/^Style has/.test(r.reason) && <span className="k-ps">{r.reason.match(/\d+/)?.[0]} days</span>}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </Panel>}

      <Panel title="Rules" glyph="log">
        <ol className="m-0 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          <li>Live products are grouped by style code (e.g. SDCP). Each colour product counts its units in stock across sizes.</li>
          <li>A style needs 3 or more live colours. A colour qualifies when all 3 hold: high inventory (1.5× the style’s median colour and 20+ units), every size in stock (100% in-stock rate), and 90-day sales at or below the style’s median colour. The top 2 qualifying colours by inventory get ₹100 off every size.</li>
          <li>Same stock on more than one product (Men, Women and Unisex tees, hoodies and sweatshirts; Nehru, Bandhgala and Modi jackets) counts as one colour, with its sales added up. The top 2 are always two different colours, and every product of a picked colour gets the same price.</li>
          <li>3-digit prices: when ₹100 off would land on ₹1,000–1,099, the price goes to ₹999. So ₹1,199 → ₹999 and ₹1,099 → ₹999, while ₹1,299 → ₹1,199.</li>
          <li>Left out even when they qualify: style codes with under 50 days of stock (“Current Stock Days” in the production sheet, tab OOS as per Production Plan) or with no figure there, pure linen, products above ₹2,000, and style codes the team has taken out (listed under Left out). A colour already cut goes back to full price when one of these starts to apply.</li>
          <li>Excel report lists every colour with its in-stock rate, inventory and 90-day sales: yellow rows are the top 2 to clear, cream rows also qualify. It shows each style’s days of stock and why a colour was left out.</li>
          <li>The price before the cut is saved on the product. When a colour leaves its style’s top 2, it goes back to that price.</li>
          <li>MRP (compare-at) never changes. Products priced under ₹599, Pick Any, combos, sets, packs, bundles, A/B copies and pre-launch prices are skipped.</li>
          <li>A price changed by hand while cut is shown as “Left as is” and never overwritten.</li>
          <li>Every applied change is written to the Lister change log, the Master Change Log, the sheet tab “Stock price drop (daily)” and the History tab here.</li>
        </ol>
      </Panel>

      {open && <>
        <div className="fixed inset-0 z-40 bg-black/30" onClick={() => setOpen(null)} aria-hidden="true" />
        <aside role="dialog" aria-modal="true" aria-label={`Timeline of ${name(open)}`} className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col gap-4 overflow-y-auto bg-[var(--k-paper)] p-5 shadow-2xl">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="k-cap m-0">{open.code}</p>
              <h2 className="m-0 text-[18px] font-semibold leading-snug">{name(open)}</h2>
            </div>
            <button type="button" className="k-icon-btn" aria-label="Close" onClick={() => setOpen(null)}><X size={16} aria-hidden="true" /></button>
          </div>
          {openRow ? <div className="rounded-[14px] border border-[var(--k-line-2)] p-3 text-[13px]">
            <p className="k-cap m-0 mb-1">Today’s plan</p>
            <p className="m-0 flex flex-wrap items-center gap-2"><Status tone={ACT[openRow.action].tone}>{actLabel(openRow)}</Status><span className="tabular-nums">{num.format(openRow.units)} units · {openRow.ratio}× the style’s typical {num.format(openRow.median)}</span></p>
          </div> : <p className="k-ps m-0">{openLeft ? `Left out, full price: ${openLeft.reason}.` : 'Not in today’s plan.'}</p>}
          <div>
            <p className="k-cap m-0 mb-2">Price timeline</p>
            {timeline.length ? <ol className="m-0 list-none space-y-3 border-l-2 border-[var(--k-line-2)] p-0 pl-4">
              {timeline.map((t, i) => (
                <li key={i} className="text-[13px]">
                  <p className="m-0"><b>{stamp(t.at)}</b></p>
                  <p className="m-0 flex flex-wrap items-center gap-2"><Status tone={t.tone}>{t.text}</Status><span className="k-ps">by {t.by}</span></p>
                  {t.error && <p className="k-ps m-0">{t.error}</p>}
                </li>
              ))}
            </ol> : <p className="k-ps m-0">No price change applied yet for this colour.</p>}
          </div>
          {openHandle && <a className="k-btn self-start" href={`https://saadaa.in/products/${openHandle}`} target="_blank" rel="noreferrer">View on saadaa.in <ExternalLink size={13} aria-hidden="true" /></a>}
        </aside>
      </>}
    </div>
  )
}
