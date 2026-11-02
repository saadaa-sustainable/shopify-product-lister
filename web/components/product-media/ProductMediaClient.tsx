'use client'

// Product media — canvas board ProductMedia (owner, 1 Nov 2026), the Lister twin of DAM's Website Media page. Every product photo on saadaa.in:
// library rail (gender › style), style folders, colour strip, shot-type tabs, photo grid with
// name / CDN / Drive copy under each name, a selection bar (copy, download, convert, upscale)
// and the daily check (admin: mode switch + Run the check now) with its change log.

import { useEffect, useMemo, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Check, ChevronLeft, ChevronRight, Copy, FolderOpen, Link2, Maximize2, PanelLeftOpen, Play, SlidersHorizontal, X } from 'lucide-react'
import PageHero from '@/components/kit/PageHero'
import { useToast } from '@/components/ui/Toast'
import { GENDERS, SHOT_TYPES, cdnThumb, driveLink, type WebsiteMediaData, type WebsiteMediaRow, type WebsiteMediaRun } from '@/lib/website-media'
import { foldQuery, foldText, matchesFolded } from '@/lib/search/fuzzy'
import { SearchSuggest } from '@/components/search/SearchSuggest'
import type { Suggestion } from '@/lib/search/fuzzy'
import './product-media.css'

type Toast = { success: (m: string) => void; error: (m: string) => void; info: (m: string) => void }
let toast: Toast = { success: () => {}, error: () => {}, info: () => {} }
async function post(body: Record<string, unknown>): Promise<{ ok?: boolean; error?: string; added?: number; moved?: number; waiting?: number }> {
  const r = await fetch('/api/website-media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return r.json().catch(() => ({ error: `HTTP ${r.status}` }))
}

type Pick = { gender: string | null; style: string | null }
const PAGE = 60

async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    // Older browsers / embedded views refuse the async clipboard: fall back to a hidden textarea.
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    if (ok) toast.success(`${what} copied`)
    else toast.error('Copy blocked by the browser')
  }
}

/** Draw the photo on a canvas at `scale` and save it as `type` (convert / upscale, all in the browser). */
async function saveAs(r: WebsiteMediaRow, type: 'image/webp' | 'image/jpeg' | 'image/png', scale = 1) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = r.url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * scale)
  c.height = Math.round(img.naturalHeight * scale)
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, type, 0.92))
  if (!blob) throw new Error('convert failed')
  const ext = type.split('/')[1].replace('jpeg', 'jpg')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = r.file_name.replace(/\.\w+$/, '') + (scale > 1 ? `_${scale}x` : '') + '.' + ext
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

function NameRow({ r, onZoom }: { r: WebsiteMediaRow; onZoom?: () => void }) {
  const [ok, setOk] = useState<string | null>(null)
  const hit = (k: string, text: string, what: string) => { if (!text) return toast.info('Not on Drive yet'); void copyText(text, what); setOk(k); setTimeout(() => setOk(null), 1400) }
  return (
    <>
      <span className="pm-name" title={r.file_name}>{r.file_name}</span>
      <span className="pm-nm">
        <button type="button" className={ok === 'n' ? 'ok' : ''} aria-label="Copy file name" title="Copy file name" onClick={() => hit('n', r.file_name, 'Name')}>{ok === 'n' ? <Check size={14} /> : <Copy size={14} />}</button>
        <button type="button" className={ok === 'c' ? 'ok' : ''} aria-label="Copy CDN link" title="Copy CDN link" onClick={() => hit('c', r.url, 'CDN link')}>{ok === 'c' ? <Check size={14} /> : <Link2 size={14} />}</button>
        <button type="button" className={ok === 'd' ? 'ok' : ''} aria-label="Copy Drive link" title={r.drive_file_id ? 'Copy Drive link' : 'Not on Drive yet'} onClick={() => hit('d', driveLink(r.drive_file_id), 'Drive link')}>{ok === 'd' ? <Check size={14} /> : <FolderOpen size={14} />}</button>
        {onZoom && <button type="button" aria-label="See full size" title="See full size" onClick={onZoom}><Maximize2 size={14} /></button>}
      </span>
    </>
  )
}

const runTitle = (r: WebsiteMediaRun) =>
  r.status === 'failed' ? 'Check failed' : r.status === 'running' ? 'Check running…' : r.status === 'waiting_approval' ? `${r.added} new photos waiting for an OK` : r.added || r.moved || r.removed ? `${r.added} new · ${r.moved} filed on Drive · ${r.removed} off the site` : 'No changes'
const runColour = (r: WebsiteMediaRun) => (r.status === 'failed' ? '#E05252' : r.status === 'waiting_approval' ? '#F0A732' : r.added || r.moved ? '#4CAF7D' : 'var(--k-line-hover)')
const fmtWhen = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function ProductMediaClient({ data, isAdmin }: { data: WebsiteMediaData; isAdmin: boolean }) {
  const router = useRouter()
  const { show } = useToast()
  toast = { success: (m) => show(m, { tone: 'success' }), error: (m) => show(m, { tone: 'error' }), info: (m) => show(m, { tone: 'info' }) }
  const [pending, start] = useTransition()
  const [pick, setPick] = useState<Pick>({ gender: null, style: null })
  const [code, setCode] = useState<string | null>(null)
  const [shot, setShot] = useState<string>('All')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [limit, setLimit] = useState(PAGE)
  const [fmt, setFmt] = useState<'image/webp' | 'image/jpeg' | 'image/png'>('image/jpeg')
  const [busy, setBusy] = useState(false)
  const [allRuns, setAllRuns] = useState(false)
  const [zoom, setZoom] = useState<number | null>(null)
  const [libOpen, setLibOpen] = useState(false)
  const [guide, setGuide] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [ff, setFf] = useState({ type: '', colour: '', drive: '', spec: '' })

  const rows = data.rows
  const styles = useMemo(() => {
    const m = new Map<string, { gender: string; style: string; type: string; rows: WebsiteMediaRow[] }>()
    for (const r of rows) {
      const k = `${r.gender}|${r.style === '—' ? r.product_title : r.style}`
      if (!m.has(k)) m.set(k, { gender: r.gender, style: r.style === '—' ? r.product_title : r.style, type: r.style === '—' ? '' : r.style_type, rows: [] })
      m.get(k)!.rows.push(r)
    }
    return [...m.values()].sort((a, b) => b.rows.length - a.rows.length)
  }, [rows])

  const needle = q.trim().toLowerCase()
  const terms = useMemo(() => foldQuery(q), [q])
  const folded = useMemo(() => new Map(rows.map((r) => [r.url, foldText(`${r.file_name} ${r.code} ${r.product_title} ${r.style} ${r.style_type} ${r.colour} ${r.shot_type} ${r.current_name ?? ''} ${r.model_spec ?? ''}`)])), [rows])
  const activeFilters = Object.values(ff).filter(Boolean).length
  type Sug = Suggestion & { style?: string; gender?: string; code?: string }
  const pool = useMemo(() => {
    const out: Sug[] = []
    const seen = new Set<string>()
    const add = (x: Sug) => { const k = `${x.kind}|${x.label}`; if (!seen.has(k)) { seen.add(k); out.push(x) } }
    for (const r of rows) {
      const st = r.style === '—' ? r.product_title : r.style
      add({ label: st, kind: 'Style folder', style: st, gender: r.gender })
      add({ label: r.code, kind: 'Colour', style: st, gender: r.gender, code: r.code })
      add({ label: r.product_title, kind: 'Product', style: st, gender: r.gender, code: r.code })
      if (r.style !== '—') add({ label: r.style_type, kind: 'Product type' })
      add({ label: r.shot_type, kind: 'Shot type' })
    }
    return out
  }, [rows])
  const pickSuggestion = (x: Sug) => {
    if (x.style && x.gender) { go({ gender: x.gender, style: x.style }); if (x.code) setCode(x.code); setQ(''); return }
    if (x.kind === 'Shot type') { setShot(x.label); setQ(''); return }
    if (x.kind === 'Product type') { setFf((f) => ({ ...f, type: x.label, colour: '' })); setShowFilters(true); setQ(''); return }
    setQ(x.label)
  }
  const typeOptions = useMemo(() => [...new Set(rows.map((r) => r.style_type))].sort(), [rows])
  const colourOptions = useMemo(() => [...new Set(rows.filter((r) => !ff.type || r.style_type === ff.type).map((r) => r.colour))].sort(), [rows, ff.type])
  const inScope = useMemo(() => rows.filter((r) =>
    (!pick.gender || r.gender === pick.gender) &&
    (!pick.style || (r.style === '—' ? r.product_title : r.style) === pick.style) &&
    (!code || r.code === code) &&
    (!ff.type || r.style_type === ff.type) &&
    (!ff.colour || r.colour === ff.colour) &&
    (!ff.drive || (ff.drive === 'on' ? !!r.drive_file_id : !r.drive_file_id)) &&
    (!ff.spec || (ff.spec === 'yes' ? !!r.model_spec : !r.model_spec)) &&
    (!terms.length || matchesFolded(folded.get(r.url) ?? '', terms))), [rows, pick, code, terms, ff, folded])
  const shotCounts = useMemo(() => { const m = new Map<string, number>(); for (const r of inScope) m.set(r.shot_type, (m.get(r.shot_type) ?? 0) + 1); return m }, [inScope])
  const photos = useMemo(() => inScope.filter((r) => shot === 'All' || r.shot_type === shot).sort((a, b) => a.code.localeCompare(b.code) || a.slot - b.slot), [inScope, shot])
  const colours = useMemo(() => {
    if (!pick.style) return []
    const m = new Map<string, WebsiteMediaRow[]>()
    for (const r of rows) if ((r.style === '—' ? r.product_title : r.style) === pick.style) (m.get(r.code) ?? m.set(r.code, []).get(r.code)!).push(r)
    return [...m.entries()].map(([c, list]) => ({ code: c, colour: list[0].colour, cover: list.sort((a, b) => a.slot - b.slot)[0], n: list.length }))
  }, [rows, pick.style])
  const showFolders = !pick.style && !needle && !activeFilters
  const folderList = styles.filter((s) => !pick.gender || s.gender === pick.gender)
  const selected = photos.filter((r) => sel.has(r.url))
  const onDrive = rows.filter((r) => r.drive_file_id).length
  const waiting = rows.length - onDrive

  useEffect(() => {
    if (zoom === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoom(null)
      if (e.key === 'ArrowRight') setZoom((z) => (z === null ? z : Math.min(photos.length - 1, z + 1)))
      if (e.key === 'ArrowLeft') setZoom((z) => (z === null ? z : Math.max(0, z - 1)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom, photos.length])
  const zoomed = zoom === null ? null : photos[zoom] ?? null
  useEffect(() => {
    if (!libOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLibOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [libOpen])

  const go = (p: Pick) => { setLibOpen(false); setPick(p); setCode(null); setShot('All'); setSel(new Set()); setLimit(PAGE) }
  const toggle = (url: string) => setSel((s) => { const n = new Set(s); if (n.has(url)) n.delete(url); else n.add(url); return n })
  const copyAll = (kind: 'name' | 'cdn' | 'drive') => {
    const list = selected.length ? selected : photos
    const lines = list.map((r) => (kind === 'name' ? r.file_name : kind === 'cdn' ? r.url : driveLink(r.drive_file_id))).filter(Boolean)
    void copyText(lines.join('\n'), `${lines.length} ${kind === 'name' ? 'names' : kind === 'cdn' ? 'CDN links' : 'Drive links'}`)
  }
  const batch = async (scale: number, type = fmt) => {
    const list = selected.length ? selected : photos
    if (list.length > 60) return toast.error('Pick up to 60 photos at a time')
    setBusy(true)
    let done = 0
    for (const r of list) { try { await saveAs(r, type, scale); done++ } catch { /* counted below */ } }
    setBusy(false)
    toast[done === list.length ? 'success' : 'error'](`${done} of ${list.length} photos saved`)
  }
  const setMode = (m: 'automatic' | 'ask') => start(async () => { const r = await post({ action: 'mode', mode: m }); if (r.ok) { toast.success(m === 'automatic' ? 'Daily check files new photos on its own' : 'New photos will wait for your OK'); router.refresh() } else toast.error(r.error ?? 'Could not save') })
  const runNow = () => start(async () => {
    const r = await post({ action: 'run' })
    if (r.ok) { toast.success(`${r.added ?? 0} new · ${r.moved ?? 0} filed on Drive${r.waiting ? ` · ${r.waiting} still waiting` : ''}`); router.refresh() } else toast.error(r.error ?? 'Check failed')
  })

  return (
    <div className="wm">
      <PageHero
        kicker="Product media · saadaa.in photos"
        glyph="folder"
        title="Every website photo, by colour and shot type"
        count={rows.length.toLocaleString('en-IN')}
        text="Each product photo on saadaa.in with its SKU file name, the Shopify CDN link and its copy on the DAM drive (Website Product Media). A check every morning at 06:30 adds new photos."
        actions={<button type="button" className="k-btn k-btn--y" onClick={() => setGuide(true)}><Play size={14} />Video guide</button>}
      />
      <div className="k-stat-c">
        <div className="k-stat" style={{ ['--n' as string]: 4 }}>
          <div><span className="k-sv">{styles.length}</span><span className="k-sl">style folders</span></div>
          <div><span className="k-sv">{new Set(rows.map((r) => r.code)).size}</span><span className="k-sl">colours</span></div>
          <div><span className="k-sv">{onDrive.toLocaleString('en-IN')}</span><span className="k-sl">on Drive</span></div>
          <div><span className="k-sv">{waiting.toLocaleString('en-IN')}</span><span className="k-sl">waiting for Drive</span></div>
        </div>
      </div>

      <div className="pm-ops" aria-label="Daily check">
        <section className="k-panel">
          <span className="k-cap">Daily check · 06:30 IST</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
            <button type="button" className="sw" role="switch" aria-checked={data.mode === 'automatic'} disabled={!isAdmin || pending} onClick={() => setMode(data.mode === 'automatic' ? 'ask' : 'automatic')} style={{ background: data.mode === 'automatic' ? 'var(--k-inv)' : 'var(--k-line-hover)', opacity: isAdmin ? 1 : 0.6 }} aria-label="File new photos automatically">
              <span style={{ left: data.mode === 'automatic' ? 21 : 3 }} />
            </button>
            <div style={{ fontSize: 13, lineHeight: 1.4 }}><b>{data.mode === 'automatic' ? 'Automatic' : 'Ask me first'}</b><br /><span style={{ color: 'var(--k-mute)', fontSize: 12 }}>{data.mode === 'automatic' ? 'New photos go to Drive on their own.' : 'New photos wait until an admin runs the check.'}</span></div>
          </div>
          <dl className="pm-facts">
            <div><dt>Last check</dt><dd>{data.runs[0] ? fmtWhen(data.runs[0].started_at) : '—'}</dd></div>
            <div><dt>Next check</dt><dd>Tomorrow, 06:30</dd></div>
            <div><dt>Waiting for Drive</dt><dd>{waiting.toLocaleString('en-IN')}</dd></div>
            <div><dt>Unsorted photos</dt><dd>{rows.filter((r) => r.shot_type === 'Unsorted').length.toLocaleString('en-IN')}</dd></div>
          </dl>
          {isAdmin && (
            <>
              <button type="button" className="k-btn k-btn--y" style={{ width: '100%', marginTop: 12 }} disabled={pending} onClick={runNow}><Play size={14} />{pending ? 'Running…' : 'Run the check now'}</button>
              <p style={{ margin: '6px 0 0', fontSize: 11, fontWeight: 800, letterSpacing: '.1em', color: 'var(--k-brown)' }}>ADMIN ONLY</p>
            </>
          )}
        </section>
        <section className="k-panel">
          <span className="k-cap">Change log</span>
          <div className="tl" style={{ marginTop: 12 }}>
            {data.runs.slice(0, allRuns ? 40 : 3).map((r) => (
              <div key={r.id} className="tl-i">
                <span className="tl-dot" style={{ background: runColour(r) }} />
                <div>
                  <div className="tl-t">{runTitle(r)}</div>
                  <div className="tl-m">{fmtWhen(r.started_at)} · {r.trigger === 'cron' ? 'Daily check' : r.trigger === 'run_now' ? `Run now${r.run_by ? ` by ${r.run_by.split('@')[0]}` : ''}` : 'Full copy'}{r.failed ? ` · ${r.failed} failed` : ''}</div>
                  {r.notes && <div className="tl-m" style={{ whiteSpace: 'pre-line' }}>{r.notes}</div>}
                </div>
              </div>
            ))}
            {!data.runs.length && <p className="tl-m">No checks yet.</p>}
            {data.runs.length > 3 && <button type="button" className="pm-more" onClick={() => setAllRuns((v) => !v)}>{allRuns ? 'Show less' : `Show all ${data.runs.length} checks`}</button>}
          </div>
        </section>
      </div>

      <div className="pm-shell">
        {libOpen && <button type="button" className="pm-lib-scrim" aria-label="Close library" onClick={() => setLibOpen(false)} />}
        <aside id="pm-library" className={`pm-lib${libOpen ? ' is-open' : ''}`} aria-label="Library" role={libOpen ? 'dialog' : undefined} aria-modal={libOpen || undefined}>
          <div className="pm-lib-head"><b>Library</b><button type="button" aria-label="Close library" onClick={() => setLibOpen(false)}><X size={16} /></button></div>
          <h3>LIBRARY</h3>
          <button type="button" className={`pm-li${!pick.gender && !pick.style ? ' on' : ''}`} onClick={() => go({ gender: null, style: null })}><span className="ic">▦</span>All photos<b>{rows.length.toLocaleString('en-IN')}</b></button>
          <h3>FOLDERS</h3>
          {GENDERS.map((g) => {
            const list = styles.filter((s) => s.gender === g)
            if (!list.length) return null
            const open = pick.gender === g
            return (
              <div key={g}>
                <button type="button" className={`pm-li${open && !pick.style ? ' on' : ''}`} onClick={() => go({ gender: g, style: null })}><span className="ic">{open ? '▾' : '▸'}</span>{g}<b>{list.reduce((n, s) => n + s.rows.length, 0).toLocaleString('en-IN')}</b></button>
                {open && (
                  <div className="pm-sub">
                    {list.map((s) => <button key={s.style} type="button" className={`pm-li${pick.style === s.style ? ' on' : ''}`} onClick={() => go({ gender: g, style: s.style })} title={s.type}>{s.style.slice(0, 22)}<b>{s.rows.length}</b></button>)}
                  </div>
                )}
              </div>
            )
          })}
        </aside>

        <div className="pm-body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <div className="pm-tool">
              <button type="button" className="pm-libbtn" aria-controls="pm-library" aria-expanded={libOpen} onClick={() => setLibOpen(true)}><PanelLeftOpen size={15} />Library</button>
              <span className="pm-crumb">Product media{pick.gender && <> › {pick.gender}</>}{pick.style && <> › <span className="k-id">{pick.style}</span></>}{code && <> › <span className="k-id">{code}</span></>}</span>
              <SearchSuggest className="pm-search" value={q} onChange={(v) => { setQ(v); setLimit(PAGE) }} pool={pool} onPick={pickSuggestion} placeholder="Search code, product, colour, shot type…" ariaLabel="Search photos" />
              <button type="button" className="pm-fbtn" aria-pressed={showFilters} onClick={() => setShowFilters((v) => !v)}><SlidersHorizontal size={15} />Filters{activeFilters ? ` · ${activeFilters}` : ''}</button>
            </div>
            {showFilters && (
              <div className="pm-filters" role="group" aria-label="Filters">
                <label><span>Product type</span><select value={ff.type} onChange={(e) => { setFf((f) => ({ ...f, type: e.target.value, colour: '' })); setLimit(PAGE) }}><option value="">All types</option>{typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
                <label><span>Colour</span><select value={ff.colour} onChange={(e) => { setFf((f) => ({ ...f, colour: e.target.value })); setLimit(PAGE) }}><option value="">All colours</option>{colourOptions.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                <label><span>Drive copy</span><select value={ff.drive} onChange={(e) => { setFf((f) => ({ ...f, drive: e.target.value })); setLimit(PAGE) }}><option value="">Any</option><option value="on">On Drive</option><option value="waiting">Waiting for Drive</option></select></label>
                <label><span>Model spec</span><select value={ff.spec} onChange={(e) => { setFf((f) => ({ ...f, spec: e.target.value })); setLimit(PAGE) }}><option value="">Any</option><option value="yes">Has model spec</option><option value="no">No model spec</option></select></label>
                {activeFilters > 0 && <button type="button" className="pm-fclear" onClick={() => setFf({ type: '', colour: '', drive: '', spec: '' })}>Clear filters</button>}
              </div>
            )}

            {showFolders ? (
              <div className="pm-folders">
                {folderList.map((s) => {
                  const cover = [...s.rows].sort((a, b) => a.slot - b.slot)
                  const pics = [cover[0], cover.find((r) => r.code !== cover[0].code) ?? cover[1], cover[2]].filter(Boolean) as WebsiteMediaRow[]
                  return (
                    <button key={`${s.gender}|${s.style}`} type="button" className="pm-fd" onClick={() => go({ gender: s.gender, style: s.style })}>
                      <span className="pm-mo">{pics.map((r) => <img key={r.url} src={cdnThumb(r.url, 240)} alt="" loading="lazy" />)}</span>
                      <span className="pm-fd-n"><span className="pm-fd-ic">▤</span><span>{s.style.slice(0, 18)}</span><b>{s.rows.length}</b></span>
                      <i>{s.type || s.gender}</i>
                    </button>
                  )
                })}
                {!folderList.length && <p className="pm-empty">No photos yet — the first daily check fills this page.</p>}
              </div>
            ) : (
              <>
                {colours.length > 1 && (
                  <div className="pm-cols" role="tablist" aria-label="Colour">
                    {colours.map((c) => (
                      <button key={c.code} type="button" className={`pm-col${code === c.code ? ' on' : ''}`} onClick={() => { setCode(code === c.code ? null : c.code); setShot('All'); setLimit(PAGE) }}>
                        <img src={cdnThumb(c.cover.url, 200)} alt="" loading="lazy" />
                        <span>{c.code}</span><i>{c.n} photos</i>
                      </button>
                    ))}
                  </div>
                )}
                <div className="k-tabs" role="tablist" aria-label="Shot type">
                  {['All', ...SHOT_TYPES].filter((s) => s === 'All' || shotCounts.get(s)).map((s) => (
                    <button key={s} type="button" role="tab" aria-selected={shot === s} className={`k-tab${shot === s ? ' on' : ''}`} onClick={() => { setShot(s); setLimit(PAGE) }}>{s}<b>{s === 'All' ? inScope.length : shotCounts.get(s)}</b></button>
                  ))}
                </div>
                <div className="pm-grid">
                  {photos.slice(0, limit).map((r, i) => (
                    <div key={r.url} className="pm-ph">
                      <button type="button" className={sel.has(r.url) ? 'sel' : ''} onClick={() => toggle(r.url)} aria-pressed={sel.has(r.url)} aria-label={`Select ${r.file_name}`}>
                        <img src={cdnThumb(r.url)} alt={r.product_title} loading="lazy" />
                        <span className={`pm-ck${sel.has(r.url) ? ' on' : ''}`}>{sel.has(r.url) && <Check size={13} />}</span>
                        <span className="pm-cat">{r.shot_type}</span>
                      </button>
                      <NameRow r={r} onZoom={() => setZoom(i)} />
                    </div>
                  ))}
                </div>
                {!photos.length && <p className="pm-empty">No photos match.</p>}
                {photos.length > limit && <button type="button" className="pm-more" onClick={() => setLimit((n) => n + PAGE * 2)}>Show more ({photos.length - limit} left)</button>}
                <div className="pm-bar">
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>{selected.length ? `${selected.length} selected` : `All ${photos.length} in view`}</span>
                  <button type="button" className="k-btn" onClick={() => copyAll('name')}>Copy names</button>
                  <button type="button" className="k-btn" onClick={() => copyAll('cdn')}>Copy CDN</button>
                  <button type="button" className="k-btn" onClick={() => copyAll('drive')}>Copy Drive</button>
                  <span className="pm-seg" role="radiogroup" aria-label="Format">
                    {(['image/jpeg', 'image/webp', 'image/png'] as const).map((t) => <button key={t} type="button" className={fmt === t ? 'on' : ''} onClick={() => setFmt(t)}>{t.split('/')[1].replace('jpeg', 'JPG').toUpperCase()}</button>)}
                  </span>
                  <button type="button" className="k-btn k-btn--y" disabled={busy} onClick={() => batch(1)}>{busy ? 'Saving…' : 'Download'}</button>
                  <button type="button" className="k-btn" disabled={busy} onClick={() => batch(2)} title="Doubles the pixel size in the browser (resize, not AI)">Upscale 2×</button>
                  {selected.length > 0 && <button type="button" className="k-btn" onClick={() => setSel(new Set())}>Clear</button>}
                </div>
              </>
            )}
          </div>

        </div>
      </div>
      {guide && createPortal(
        // Portal to <body>: inside the animated main column a fixed overlay only covered the content area.
        <div className="wm wm-portal">
          <div className="pm-zoom" role="dialog" aria-modal="true" aria-label="Website Media video guide" onClick={() => setGuide(false)}>
            <div className="pm-guide-card" onClick={(e) => e.stopPropagation()}>
              <div className="pm-guide-head">
                <div><b>Video guide · Website Media</b><span>90 seconds: where to find it, folders, search, copy links, download, filters and the daily check.</span></div>
                <button type="button" aria-label="Close video guide" onClick={() => setGuide(false)}><X size={18} /></button>
              </div>
              <video className="pm-guide" src="/guides/website-media.mp4" controls autoPlay playsInline />
            </div>
          </div>
        </div>,
        document.body,
      )}
      {zoomed && createPortal(
        <div className="wm wm-portal">
        <div className="pm-zoom" role="dialog" aria-modal="true" aria-label={zoomed.file_name} onClick={() => setZoom(null)}>
          <div className="pm-zoom-in" onClick={(e) => e.stopPropagation()}>
            <div className="pm-zoom-fig">
              <img src={cdnThumb(zoomed.url, 1600)} alt={zoomed.product_title} />
              {zoom! > 0 && <button type="button" className="pm-zoom-nav l" aria-label="Previous photo" onClick={(e) => { e.stopPropagation(); setZoom(zoom! - 1) }}><ChevronLeft size={26} /></button>}
              {zoom! < photos.length - 1 && <button type="button" className="pm-zoom-nav r" aria-label="Next photo" onClick={(e) => { e.stopPropagation(); setZoom(zoom! + 1) }}><ChevronRight size={26} /></button>}
            </div>
            <div className="pm-zoom-cap">
              <span className="pm-zoom-t">{zoomed.shot_type} · {zoomed.product_title} · {(zoom ?? 0) + 1} of {photos.length}</span>
              <NameRow r={zoomed} />
            </div>
          </div>
          <button type="button" className="pm-zoom-x" aria-label="Close" onClick={() => setZoom(null)}><X size={20} /></button>
        </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
