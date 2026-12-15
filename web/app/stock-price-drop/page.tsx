'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { PageHero, Panel, StatStrip, Status, type StatusTone } from '@/components/kit'

type Action = 'cut' | 'restore' | 'keep' | 'hand-edited'
type Row = { code: string; productId: string; title: string; handle: string; units: number; median: number; ratio: number; colours: number; action: Action; from: number; to: number; note?: string }
type Plan = { builtAt: string; styles: number; checked: number; cut: number; restore: number; keep: number; flagged: number; rows: Row[] }
type Result = { productId: string; ok: boolean; error?: string }
type Data = { mode: 'preview' | 'auto'; plan: Plan | null; lastApply: { at: string; by: string; ok: number; failed: number; results: Result[] } | null; sheet: string | null; sheetUrl: string; canApply: boolean }

const num = new Intl.NumberFormat('en-IN')
const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
const stamp = (iso?: string) => (iso ? `${when.format(new Date(iso))} IST` : '—')
const ACT: Record<Action, { label: string; tone: StatusTone }> = {
  cut: { label: '₹100 off', tone: 'warn' },
  restore: { label: 'Back to full price', tone: 'ok' },
  keep: { label: 'Stays ₹100 off', tone: 'muted' },
  'hand-edited': { label: 'Left as is', tone: 'bad' },
}
const short = (t: string) => t.replace(/^(Women|Men|Unisex)\s+/i, '')

export default function StockPriceDropPage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'rebuild' | 'apply' | 'mode'>('')
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/stock-price-drop', { cache: 'no-store' })
      if (!r.ok) throw new Error()
      setData(await r.json() as Data); setError('')
    } catch { setError('Couldn’t load the stock price drop plan.') }
  }, [])
  useEffect(() => { load() }, [load])

  async function post(action: 'rebuild' | 'apply' | 'mode', extra: Record<string, string> = {}) {
    setBusy(action); setMsg('')
    try {
      const r = await fetch('/api/stock-price-drop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) })
      const j = await r.json().catch(() => ({})) as { error?: string; applied?: number; failed?: number }
      if (!r.ok) throw new Error(j.error || 'Request failed')
      if (action === 'apply') setMsg(`${j.applied ?? 0} products updated${j.failed ? `, ${j.failed} failed` : ''}. Logged in the change log.`)
      if (action === 'rebuild') setMsg('Plan rebuilt from live stock.')
      await load()
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Request failed') }
    setBusy('')
  }

  const plan = data?.plan
  const pending = (plan?.cut ?? 0) + (plan?.restore ?? 0)
  const status = useMemo(() => new Map((data?.lastApply?.results ?? []).map(r => [r.productId, r])), [data])
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const r of plan?.rows ?? []) { if (!m.has(r.code)) m.set(r.code, []); m.get(r.code)!.push(r) }
    return [...m.entries()]
  }, [plan])

  function confirmApply() {
    if (!plan || !pending) return
    if (window.confirm(`This changes live prices on saadaa.in: ${plan.cut} colours get ₹100 off and ${plan.restore} go back to full price. The plan is rebuilt from live stock first. Continue?`)) post('apply')
  }
  function toggleMode() {
    if (!data) return
    const next = data.mode === 'auto' ? 'preview' : 'auto'
    const text = next === 'auto' ? 'Switch to automatic? From the next daily run, prices change on their own every day at 2:30 AM IST.' : 'Switch back to preview? The daily run will only build the list; prices change when someone presses Apply.'
    if (window.confirm(text)) post('mode', { mode: next })
  }

  return (
    <div className="space-y-6">
      <PageHero
        glyph="tag"
        title="Stock price drop"
        text={<>Every day at <b>2:30 AM IST</b>, the 2 colours of each style with clearly more stock than the rest (1.5× the style’s typical colour, 20+ units, 3+ colours) get <b>₹100 off</b>. When a colour drops out of its style’s top 2, it goes back to its saved price. MRP never changes.</>}
        actions={<>
          {data && <Status tone={data.mode === 'auto' ? 'ok' : 'muted'}>{data.mode === 'auto' ? 'Automatic' : 'Preview: prices change on Apply'}</Status>}
          <button className="k-btn" type="button" disabled={!!busy} onClick={() => post('rebuild')}>{busy === 'rebuild' ? 'Rebuilding…' : 'Rebuild now'}</button>
          {data?.canApply && <button className="k-btn k-btn--k" type="button" disabled={!!busy || !pending} onClick={confirmApply}>{busy === 'apply' ? 'Applying…' : `Apply ${pending} changes`}</button>}
          {data?.canApply && <button className="k-btn" type="button" disabled={!!busy} onClick={toggleMode}>{data.mode === 'auto' ? 'Switch to preview' : 'Switch to automatic'}</button>}
          {data && <a className="k-btn" href={data.sheetUrl} target="_blank" rel="noreferrer">Sheet <ExternalLink size={13} aria-hidden="true" /></a>}
        </>}
      />
      {msg && <p className="k-ps m-0" role="status">{msg}</p>}
      {error && <p className="k-ps m-0" role="alert">{error}</p>}
      {!data && !error && <p className="k-ps m-0" role="status">Loading…</p>}

      {plan && <StatStrip label="Latest plan" items={[
        { value: stamp(plan.builtAt), label: 'plan built' },
        { value: num.format(plan.styles), label: 'styles checked' },
        { value: num.format(plan.cut), label: 'colours to cut ₹100' },
        { value: num.format(plan.restore), label: 'back to full price' },
        { value: num.format(plan.keep), label: 'staying ₹100 off' },
      ]} />}
      {data?.lastApply && <p className="k-ps m-0">Last applied {stamp(data.lastApply.at)} by {data.lastApply.by}: {data.lastApply.ok} updated{data.lastApply.failed ? `, ${data.lastApply.failed} failed` : ''}.</p>}
      {data && !plan && <Panel title="No plan yet"><p className="k-ps m-0">The first daily run builds it. Press Rebuild now to build it from live stock.</p></Panel>}

      {groups.length > 0 && <Panel title="Styles with a change" glyph="tag" sub={`${groups.length} styles · ${plan!.flagged ? `${plan!.flagged} flagged` : 'none flagged'}`}>
        <div className="space-y-4">
          {groups.map(([code, rows]) => (
            <section key={code} className="rounded-[16px] border border-[var(--k-line-2)] bg-[var(--k-paper)] p-3">
              <h3 className="m-0 mb-2 flex flex-wrap items-baseline gap-2 text-[14px] font-semibold">{code}<span className="k-cap">{rows[0].colours} colours · typical {num.format(rows[0].median)} units</span></h3>
              <ul className="m-0 list-none p-0">
                {rows.map(r => {
                  const res = status.get(r.productId)
                  return (
                    <li key={r.productId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--k-line-2)] py-2 text-[13px] last:border-0">
                      <a className="min-w-0 flex-[1_1_220px] break-words underline-offset-2 hover:underline" href={`https://saadaa.in/products/${r.handle}`} target="_blank" rel="noreferrer">{short(r.title)}</a>
                      <span className="tabular-nums">{num.format(r.units)} units · {r.ratio}×</span>
                      <span className="tabular-nums">{r.from === r.to ? `₹${num.format(r.from)}` : <>₹{num.format(r.from)} → <b>₹{num.format(r.to)}</b></>}</span>
                      <Status tone={ACT[r.action].tone}>{ACT[r.action].label}</Status>
                      {res && <Status tone={res.ok ? 'ok' : 'bad'}>{res.ok ? 'Applied' : 'Failed'}</Status>}
                      {(r.note || res?.error) && <span className="k-ps basis-full">{r.note || res?.error}</span>}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </Panel>}

      <Panel title="Rules" glyph="log">
        <ol className="m-0 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          <li>Live products are grouped by style code (e.g. SDCP). Each colour product counts its units in stock across sizes.</li>
          <li>A style needs 3 or more live colours. Its top 2 colours get ₹100 off every size, only if each holds 1.5× the style’s median colour and 20+ units.</li>
          <li>The price before the cut is saved on the product. When a colour leaves its style’s top 2, it goes back to that price.</li>
          <li>MRP (compare-at) never changes. Pick Any, combos, sets, packs, bundles, A/B copies and pre-launch prices are skipped.</li>
          <li>A price changed by hand while cut is shown as “Left as is” and never overwritten.</li>
          <li>Every applied change is written to the Lister change log and the Master Change Log, and the sheet tab “Stock price drop (daily)”.</li>
        </ol>
      </Panel>
    </div>
  )
}
