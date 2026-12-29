'use client'

import { useEffect, useRef, useState } from 'react'
import { addDays, finishedHeadline, SHEET_COLUMNS, todayIST } from '@/lib/wallet-rules'
import { api, Confirm, day, type Dir, Failed, type Go, inr, inr2, plural, runClock, time, useLoad, useNow, Working, type Batch } from './shared'

function Steps({ step, done }: { step: number; done: boolean }) {
  return (
    <ol className="wl-steps" aria-label="Steps">
      {['Upload', 'Review', 'Run'].map((l, i) => {
        const past = i + 1 < step || done, now = i + 1 === step && !done
        return <li key={l} className={past ? 'past' : now ? 'now' : ''} aria-current={now ? 'step' : undefined}><span className="n">{past ? '✓' : i + 1}</span>{l}</li>
      })}
    </ol>
  )
}

// ── Bulk credit (board Bulk) ──────────────────────────────────────────────────────────────────────

interface SheetRow { row_no: number; raw: Record<string, string>; direction: Dir | null; amount: number | null; reason: string | null; expires_on: string | null; display_name: string | null }
interface BatchView { batch: Batch; rows?: SheetRow[]; problems: { row_no: number; raw: Record<string, string>; problem: string; line_id: number | null }[]; summary?: { customers: number; adds: number; add_amount: number; deducts: number; deduct_amount: number } | null; dup?: { id: string; code: string; status: string } | null
  repeat?: { id: string; code: string; status: string; rows: number } | null; pending?: number; moved?: { added: number; deducted: number; wallets: number } | null }

const JOB_MIN_ROWS = 300 // same as lib/wallet-job
const COLUMN_HELP = ['Mobile number, email or Shopify customer ID', 'Rupees, above 0', 'add or deduct; blank = add', 'Shown on the customer’s passbook', 'Order number, optional', 'YYYY-MM-DD, adds only; blank = never']
const JOB_STAGES = ['resolve', 'lines', 'credit', 'debit', 'history']
const JOB_STAGE_LABEL: Record<string, string> = { resolve: 'Finding the customers in Shopify', lines: 'Writing ledger lines', credit: 'Adding in Shopify', debit: 'Deducting in Shopify', history: 'Updating customer pages', done: 'Done' }
// Share of the bar each stage owns; inside a stage Shopify's own count of finished lines moves it.
const JOB_SPAN: Record<string, [number, number]> = { resolve: [0, 15], lines: [15, 20], credit: [20, 60], debit: [60, 95], history: [95, 100], done: [100, 100] }
function jobPct(b: Batch): number {
  if (b.status === 'done') return 100
  const [a, z] = JOB_SPAN[b.job_stage ?? 'resolve'] ?? [0, 0]
  const f = b.job_total ? Math.min(1, (b.job_done ?? 0) / b.job_total) : 0
  return Math.round(a + (z - a) * f)
}
async function gzipBase64(f: File): Promise<string> {
  const gz = await new Response(f.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
  let bin = ''
  const u = new Uint8Array(gz)
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(bin)
}

export default function Bulk({ go }: { go: Go }) {
  const list = useLoad<{ batches: Batch[] }>('/api/wallet/bulk')
  const [view, setView] = useState<BatchView | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const [allFix, setAllFix] = useState(false)
  const [jobPick, setJobPick] = useState(false)
  const [again, setAgain] = useState('') // sheet id whose repeated rows were confirmed
  const [allRows, setAllRows] = useState(false)
  const stop = useRef(false)
  const file = useRef<HTMLInputElement>(null)

  async function upload(f: File) {
    setError(null); setBusy(true); setAllFix(false)
    try {
      // big sheets go compressed: a lakh rows is ~5 MB of text, over the server's request limit
      const sheet = f.size > 1_000_000 ? { csvGz: await gzipBase64(f) } : { csv: await f.text() }
      setView(await api<BatchView>('/api/wallet/bulk', { action: 'check', fileName: f.name, ...sheet })); setJobPick(false); setAllRows(false)
    }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  async function run() {
    if (!view) return
    setConfirm(false); setBusy(true); setError(null); stop.current = false
    try {
      let v = view
      const job = v.batch.rows_ready > JOB_MIN_ROWS || jobPick
      // show the running card at once; the first answer from Shopify replaces it with real counts
      if (v.batch.status === 'checked') setView({ ...v, batch: { ...v.batch, status: 'running', mode: job ? 'job' : 'rows', job_stage: job ? 'resolve' : null, started_at: new Date().toISOString() } })
      const repeatOk = again === v.batch.id
      for (;;) {
        v = await api<BatchView>('/api/wallet/bulk', { action: 'run', id: v.batch.id, confirm: true, job, repeatOk }); setView(v)
        if (v.batch.status !== 'running' || stop.current) break
        if (v.batch.mode === 'job') await new Promise(r => setTimeout(r, 5000)) // Shopify works on its side; look again in 5 s
      }
      list.load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      const now = await api<BatchView>(`/api/wallet/bulk?id=${view.batch.id}`).catch(() => null) // what the server really holds
      if (now) setView(now)
    } finally { setBusy(false) }
  }
  async function cancel() {
    if (!view) return
    stop.current = true
    setError(null)
    await api('/api/wallet/bulk', { action: 'cancel', id: view.batch.id }).catch(e => setError(e instanceof Error ? e.message : String(e)))
    setView(await api<BatchView>(`/api/wallet/bulk?id=${view.batch.id}`)); list.load()
  }
  // examples live on the page only: the download is a blank sheet, so an untouched template can never credit anyone
  const sampleRows = [['9876543210', '500', 'add', 'Late delivery', '#1601204', ''], ['anita@example.com', '250', 'add', 'Festive goodwill', '', addDays(todayIST(), 90)], ['8204127830262', '100', 'deduct', 'Credit given twice', '', '']]
  const blank = `${SHEET_COLUMNS.join(',')}\n`
  const open = async (id: string) => { setAllFix(false); setAllRows(false); setError(null); setView(await api<BatchView>(`/api/wallet/bulk?id=${id}`)) }
  const fresh = () => { setView(null); setError(null); list.load() }

  const b = view?.batch
  const sum = view?.summary ?? null
  const pending = view?.pending ?? 0, moved = view?.moved
  const handled = b ? Math.min(b.rows_ready, b.rows_done + b.rows_failed + pending) : 0
  const rawPct = !b ? 0 : b.mode === 'job' ? jobPct(b) : b.rows_ready ? Math.round((handled / b.rows_ready) * 100) : 0
  const peak = useRef<{ id: string; pct: number }>({ id: '', pct: 0 }) // a stage switch must never move the bar back
  if (b && peak.current.id !== b.id) peak.current = { id: b.id, pct: 0 }
  const pct = b?.status === 'running' ? (peak.current.pct = Math.max(peak.current.pct, rawPct)) : rawPct
  const now = useNow(b?.status === 'running')
  const who = b ? plural(sum?.customers ?? b.rows_ready, 'customer') : ''
  const mixed = !!sum && sum.adds > 0 && sum.deducts > 0
  const onlyDeduct = sum ? sum.adds === 0 && sum.deducts > 0 : !!b && b.amount_total < 0
  const workLabel = !b ? '' : b.mode === 'job'
    ? `${JOB_STAGE_LABEL[b.job_stage ?? 'resolve'] ?? b.job_stage}${b.job_total ? ` · ${(b.job_done ?? 0).toLocaleString('en-IN')} of ${b.job_total.toLocaleString('en-IN')}` : ''}`
    : `${handled.toLocaleString('en-IN')} of ${b.rows_ready.toLocaleString('en-IN')} lines through Shopify`
  const stepNo = !b ? 1 : b.status === 'checked' ? 2 : 3
  const finished = b && ['done', 'cancelled', 'failed'].includes(b.status)
  const goal = !b ? '' : (mixed ? `${who} · ${inr(sum!.add_amount)} in, ${inr(sum!.deduct_amount)} out`
      : `${who} ${onlyDeduct ? 'lose' : 'get'} ${inr(sum ? (onlyDeduct ? sum.deduct_amount : sum.add_amount) : Math.abs(b.amount_total))}`)
  const head = !b ? '' : b.status === 'checked' || b.status === 'running' ? goal // the bar carries the count while it runs
    : b.status === 'done' ? (moved ? finishedHeadline(moved, pending) : 'Run finished') : b.status === 'cancelled' ? `Stopped at ${b.rows_done.toLocaleString('en-IN')} of ${b.rows_ready.toLocaleString('en-IN')}` : 'This sheet failed'
  const sub = !b ? '' : b.status === 'checked' ? `${b.rows_to_fix ? `${plural(b.rows_to_fix, 'row')} need a fix and stay out.` : `All ${plural(b.rows_total, 'row')} are ready.`} Shopify matches each customer when the run starts; nothing moves before you confirm.`
    : b.status === 'running' && b.mode === 'job' ? (/^(Waiting|Could not)/.test(b.job_note ?? '') ? `${b.job_note}.` : 'One Shopify bulk job: you can close this page. The Lister checks on it every 5 minutes.')
    : b.status === 'running' ? (busy ? 'Keep this page open while it runs. It never credits anyone twice.' : 'Paused. Press Continue to carry on; nobody is credited twice.')
    : `Sheet ${b.code}${b.mode === 'job' && b.job_note ? ` · ${b.job_note}` : ''} · ${b.rows_failed.toLocaleString('en-IN')} failed${pending ? ` · ${pending.toLocaleString('en-IN')} not confirmed yet, do not add again` : ''} · ${plural(b.rows_to_fix, 'row')} left out · every line is in the ledger.`
  const fixes = view?.problems ?? []
  const rows = view?.rows ?? []
  const runs = list.data?.batches ?? []
  const anyRunning = runs.some(x => x.status === 'running')
  useEffect(() => { // the run list keeps itself current while a run is going
    if (!anyRunning) return
    const t = setInterval(() => list.load(), 10_000)
    return () => clearInterval(t)
  }, [anyRunning, list.load]) // eslint-disable-line react-hooks/exhaustive-deps
  const runPct = (x: Batch) => x.mode === 'job' ? jobPct(x) : x.rows_ready ? Math.round(((x.rows_done + x.rows_failed) / x.rows_ready) * 100) : 0
  const runState = (x: Batch) => x.status === 'running' ? 'Running' : x.status === 'cancelled' ? 'Stopped' : x.status === 'failed' ? 'Failed' : 'Done' // failures have their own column
  const when = (t?: string | null) => (t ? `${day(t, false)}, ${time(t)}` : '—')
  return (
    <>
      {b && <Steps step={stepNo} done={!!finished} />}
      <section className="k-panel wl-panel">
        {!b && <div className="wl-stack">
            <div className="wl-ph"><h2>Many customers at once</h2></div>
          <label className={`wl-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) upload(f) }}>
            <svg width="56" height="56" viewBox="0 0 24 24" className="wl-g" aria-hidden><path className="kp" d="M6 2.8h8.6L19 7.2v13a1.2 1.2 0 0 1-1.2 1.2H6a1.2 1.2 0 0 1-1.2-1.2V4A1.2 1.2 0 0 1 6 2.8Z" /><path className="ky" d="M14.6 2.8v4.4H19" /><path d="M8 11h8M8 14h3" stroke="var(--k-sand)" /><circle className="kr" cx="15.4" cy="17" r="3.2" /><path d="M15.4 18.6v-3.2M14 16.6l1.4-1.4 1.4 1.4" stroke="#FFFFFF" strokeWidth="1.3" /></svg>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{busy ? 'Checking the sheet…' : 'Drop the sheet here'}</span>
            <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>CSV · up to 2,00,000 rows · nothing is sent before you confirm</span>
            <input ref={file} type="file" accept=".csv,text/csv" disabled={busy} aria-label="Choose a CSV sheet" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
          {error && <div className="wl-note bad" role="alert"><span>{error}</span></div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span className="wl-who fmt"><b>Sheet format</b><small>Use these column names. The rows below are examples only.</small></span>
              <a className="k-btn" href={`data:text/csv;charset=utf-8,${encodeURIComponent(blank)}`} download="wallet-sheet.csv">Download blank sheet</a>
            </div>
            <div className="wl-sheet"><table>
              <thead><tr>{SHEET_COLUMNS.map(c => <th key={c} scope="col">{c}{c === 'phone_or_email' || c === 'amount' || c === 'reason' ? ' *' : ''}</th>)}</tr></thead>
              <tbody>
                {sampleRows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={j === 0 || j === 5 ? 'mono' : ''}>{v || '—'}</td>)}</tr>)}
                <tr className="wl-colhelp">{COLUMN_HELP.map((h, j) => <td key={j}>{h}</td>)}</tr>
              </tbody>
            </table></div>
            <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>Up to 2,00,000 rows; one sheet runs at a time. Customers are not emailed.</span>
          </div>
        </div>}
        {b && <div className="wl-pop" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="k-cap wl-ell" title={b.file_name}>{b.file_name}</span>
            <h2 className="wl-verdict">{head}</h2>
            <p className="wl-sub">{sub}</p>
          </div>
          {b.status === 'checked' && <>
            <div className="wl-stats">
              <div><span className="wl-mute">Ready</span><b>{b.rows_ready.toLocaleString('en-IN')}</b></div>
              <div><span className="wl-mute">To fix</span><b className={b.rows_to_fix ? 'bad' : ''}>{b.rows_to_fix.toLocaleString('en-IN')}</b></div>
              {sum ? <>
                {sum.adds > 0 && <div><span className="wl-mute">Added</span><b>+{inr(sum.add_amount)}</b></div>}
                {sum.deducts > 0 && <div><span className="wl-mute">Deducted</span><b>−{inr(sum.deduct_amount)}</b></div>}
              </> : <div><span className="wl-mute">{b.amount_total >= 0 ? 'Credit given' : 'Credit taken'}</span><b>{inr(Math.abs(b.amount_total))}</b></div>}
            </div>
            {b.rows_ready > JOB_MIN_ROWS
              ? <p style={{ fontSize: 13, color: 'var(--k-mute)', margin: 0 }}>Runs as one Shopify bulk job: Shopify does the work on its side, so you can close this page.</p>
              : <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--k-mute)' }}>
                  <input type="checkbox" checked={jobPick} onChange={e => setJobPick(e.target.checked)} /> Run as one Shopify bulk job (for big sheets; nothing to keep open)</label>}
          </>}
          {b.status !== 'checked' && <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Working label={b.status === 'running' ? workLabel : b.status === 'done' ? (pending ? 'Run finished' : 'Every line is through') : `Stopped at ${handled.toLocaleString('en-IN')} of ${b.rows_ready.toLocaleString('en-IN')}`} pct={pct} done={b.status === 'done'} />
            <span className="wl-clock">{[b.mode === 'job' && b.status === 'running' ? `Step ${Math.max(1, JOB_STAGES.indexOf(b.job_stage ?? 'resolve') + 1)} of ${JOB_STAGES.length}` : '', runClock(b.started_at ?? null, b.finished_at ?? null, pct, b.status === 'running', now)].filter(Boolean).join(' · ')}</span>
          </div>}
          {fixes.length > 0 && <div className="wl-fixes">
            <span className="k-cap">{b.status === 'checked' ? 'Rows to fix' : 'Rows left out or failed'}</span>
            {(allFix ? fixes : fixes.slice(0, 5)).map(p => (
              <div key={p.row_no} className="wl-fix">
                <span className="mono" style={{ fontSize: 12, color: 'var(--k-mute)' }}>Row {p.row_no}</span>
                <span className="mono wl-ell" style={{ fontSize: 12.5 }}>{p.raw.phone_or_email || '—'}</span>
                <span className="bad">{p.problem}</span>
              </div>
            ))}
            {fixes.length > 5 && !allFix && <span style={{ display: 'block', padding: '12px 8px 0', borderTop: '1px solid var(--k-line-4)', fontSize: 13, color: 'var(--k-mute)' }}>
              + {plural(fixes.length - 5, 'more row')} · <button type="button" className="wl-linkbtn" onClick={() => setAllFix(true)}>show all {fixes.length}</button></span>}
          </div>}
          {b.status === 'checked' && view?.repeat && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="wl-note bad" role="alert"><span>{plural(view.repeat.rows, 'row')} of this sheet already ran as {view.repeat.code}. Running it moves that money again. <button type="button" className="wl-linkbtn" onClick={() => open(view.repeat!.id)}>Open {view.repeat.code}</button></span></div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={again === b.id} onChange={e => setAgain(e.target.checked ? b.id : '')} /> Move that money again</label>
          </div>}
          {b.status === 'checked' && !view?.repeat && view?.dup && <div className="wl-note" role="alert"><span>A sheet named {b.file_name} {view.dup.status === 'running' ? 'is already running' : 'already ran'} as {view.dup.code}. Running this one too moves the money again. <button type="button" className="wl-linkbtn" onClick={() => open(view.dup!.id)}>Open {view.dup.code}</button></span></div>}
          {b.status === 'checked' && rows.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              <span className="k-cap">What each customer gets</span>
              <div className="wl-sheet"><table>
                <thead><tr>{['Row', 'Customer', 'Type', 'Amount', 'Reason', 'Expires'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>{(allRows ? rows : rows.slice(0, 20)).map(r => (
                  <tr key={r.row_no}>
                    <td className="mono" style={{ color: 'var(--k-mute)' }}>{r.row_no}</td>
                    <td className="mono wl-ell" style={{ maxWidth: 260 }}>{r.display_name || r.raw.phone_or_email}</td>
                    <td>{r.direction === 'debit' ? 'Deduct' : 'Add'}</td>
                    <td className={`num${r.direction === 'debit' ? '' : ' add'}`}>{r.direction === 'debit' ? '−' : '+'}{inr2(Number(r.amount ?? 0))}</td>
                    <td className="wl-ell" style={{ maxWidth: 280 }}>{r.reason}</td>
                    <td>{r.direction === 'debit' ? '—' : r.expires_on ? day(r.expires_on) : 'Never'}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              {(rows.length > 20 && !allRows) ? <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>Showing 20 of {b.rows_ready.toLocaleString('en-IN')} · <button type="button" className="wl-linkbtn" onClick={() => setAllRows(true)}>show {rows.length < b.rows_ready ? `the first ${rows.length}` : `all ${rows.length}`}</button></span>
                : b.rows_ready > rows.length ? <span style={{ fontSize: 13, color: 'var(--k-mute)' }}>Showing the first {rows.length.toLocaleString('en-IN')} of {b.rows_ready.toLocaleString('en-IN')}; the rest follow the same sheet.</span> : null}
            </div>}
          {error && <div className="wl-note bad" role="alert"><span>{error}</span></div>}
          <div className="wl-acts end">
            {b.status === 'checked' && <>
              <button type="button" className="k-btn" onClick={cancel} disabled={busy}>Discard</button>
              <button type="button" className="k-btn" onClick={fresh}>Another sheet</button>
              <button type="button" className="k-btn k-btn--y" disabled={!b.rows_ready || busy || (!!view?.repeat && again !== b.id)} onClick={() => setConfirm(true)}>
                {mixed ? `Run ${plural(b.rows_ready, 'line')}` : `${onlyDeduct ? 'Deduct from' : 'Credit'} ${who}`}</button>
            </>}
            {b.status === 'running' && (busy ? <button type="button" className="k-btn" onClick={cancel}>Stop</button>
              : <><button type="button" className="k-btn" onClick={cancel}>Stop</button><button type="button" className="k-btn k-btn--y" onClick={run}>Continue</button></>)}
            {finished && <>
              <button type="button" className="k-btn" onClick={fresh}>Another sheet</button>
              <button type="button" className="k-btn k-btn--k" onClick={() => go({ tab: 'ledger' })}>See in ledger</button>
            </>}
          </div>
        </div>}
      </section>
      <section className="k-panel wl-panel">
        <div className="wl-ph"><h2>Sheets that ran</h2>{runs.length > 0 && <small>{runs.length}</small>}</div>
        {list.error ? <Failed error={list.error} retry={list.load} /> : !list.data ? <p className="wl-empty">Loading…</p> : !runs.length ? <p className="wl-empty">No runs yet. A sheet shows here once it starts.</p> : <div className="wl-sheet wl-runs"><table>
          <thead><tr>{['Run', 'File', 'Lines', 'Done', 'Failed', 'Net', 'Status', 'Started', 'Finished', 'By'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{runs.map(x => (
            <tr key={x.id} tabIndex={0} onClick={() => { if (!busy) open(x.id) }} onKeyDown={e => { if (e.key === 'Enter' && !busy) open(x.id) }}>
              <td data-l="Run" className="mono">{x.code}</td><td data-l="File" className="wl-ell" style={{ maxWidth: 220 }}>{x.file_name}</td>
              <td data-l="Lines" className="num">{x.rows_ready.toLocaleString('en-IN')}</td><td data-l="Done" className="num">{x.rows_done.toLocaleString('en-IN')}</td>
              <td data-l="Failed" className={`num${x.rows_failed ? ' bad' : ''}`}>{x.rows_failed.toLocaleString('en-IN')}</td>
              <td data-l="Net" className="num">{x.amount_total < 0 ? '−' : ''}{inr(Math.abs(x.amount_total))}</td>
              <td data-l="Status">{x.status === 'running' ? <span className="wl-minibar"><span className="wl-progress" role="progressbar" aria-label={`${x.code} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={runPct(x)}><span style={{ width: `${runPct(x)}%` }} /></span><b className="num">{runPct(x)}%</b></span> : runState(x)}</td><td data-l="Started">{when(x.started_at)}</td><td data-l="Finished">{when(x.finished_at)}</td><td data-l="By" className="wl-ell" style={{ maxWidth: 160 }}>{x.confirmed_by ?? x.created_by ?? '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>}
      </section>
      {confirm && b && <Confirm title={mixed ? `Add ${inr(sum!.add_amount)} and deduct ${inr(sum!.deduct_amount)} across ${who}?`
          : onlyDeduct ? `Deduct ${inr(sum?.deduct_amount ?? Math.abs(b.amount_total))} from ${who}?` : `Give ${inr(sum?.add_amount ?? b.amount_total)} to ${who}?`}
        text={`Shopify store credit, each line with its own expiry.${b.rows_to_fix ? ` The ${plural(b.rows_to_fix, 'row')} to fix stay out.` : ''} Every line runs once, even if the run restarts.`}
        yes={mixed || onlyDeduct ? 'Yes, run it' : 'Yes, credit them'} busy={busy} onYes={run} onNo={() => setConfirm(false)} />}
    </>
  )
}
