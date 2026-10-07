'use client'

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { Glyph, IdChip, Panel, Status } from '@/components/kit'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { cdnImg } from '@/lib/cdn'
import { celebrateSuccess } from '@/lib/celebration'
import { AB_PUBLICATIONS, abHandle, computeAbTags, type AbCopyResult, type AbCopyRow, type AbProduct } from '@/lib/ab-copy'
import { KSelect } from './ProductFilter'

const STEPS: [string, string][] = [
  ['Copy the product', 'Images, sizes, SKUs and metafields, saved as a draft'],
  ['Link ends -2', 'e.g. /products/men-white-cotton-pant-2'],
  ['Trim tags', 'Keep list + ab-hide, so no shop page or nightly task picks it up'],
  ['PDP v2 template', 'Same product, new page design'],
  ['Hide from search', 'Search + sitemap off, added to Hide from Search'],
  ['Online Store, GoKwik + Shiprocket only', 'Not sent to Google or Facebook catalogues'],
  ['Copy stock per size', 'Then keep B equal to A'],
  ['Turn it on', 'Activate and re-check it stays active'],
]
const SHOWN_REMOVED = 9
const CHANNELS_B = AB_PUBLICATIONS.map(p => p.name).join(', ')
const rupees = (p: string) => (p ? `₹${Number(p).toLocaleString('en-IN')}` : '—')
const lbl = 'absolute whitespace-nowrap rounded-[8px] border border-[var(--k-line-2)] bg-[var(--k-paper)] px-[7px] py-[2px] font-[family-name:var(--k-mono)] text-[10.5px] text-[var(--k-brown)]'

/** Hero art: the original product photo (A, live) and its dashed hidden copy (B, PDP v2). */
export function AbArt({ image, title }: { image: string; title: string }) {
  const img = cdnImg(image, 160)
  const photo = 'absolute rounded-[14px] object-cover shadow-[0_18px_30px_-18px_rgba(140,90,43,.6),0_1px_2px_rgba(44,36,32,.08)]'
  return (
    <div role="img" aria-label={`${title} on the live default page, and its hidden copy on PDP v2`} className="relative mx-auto h-[240px] w-full max-w-[420px] max-sm:ml-0 max-sm:[zoom:.74]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img} alt="" className={`${photo} left-[56%] top-[30px] h-[176px] w-[132px] border-2 border-dashed border-[var(--k-sand)] opacity-[.92]`} />
      <svg viewBox="0 0 420 240" className="absolute inset-0 h-full w-full" fill="none" aria-hidden="true">
        <path className="k-draw" pathLength={1} d="M160 92 C 196 56, 214 60, 232 82" stroke="var(--k-sand)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img} alt="" className={`${photo} left-[4.3%] top-[26px] h-[184px] w-[138px] border-[3px] border-[var(--k-paper)]`} />
      <span className={`${lbl} left-[4.3%] top-[4px]`}>A · default PDP · live</span>
      <span className={`${lbl} left-[56%] top-[6px]`}>B · PDP v2 · …-2</span>
      <span className={`${lbl} left-[5.2%] top-[216px]`}>all pages + search</span>
      <span className={`${lbl} left-[57%] top-[214px]`}>own link only</span>
    </div>
  )
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const toast = useToast()
  const copy = () => navigator.clipboard.writeText(text).then(() => toast.show('Copied', { tone: 'success' }), () => toast.show('Could not copy', { tone: 'error' }))
  return <button type="button" onClick={copy} aria-label={label} className="k-btn !min-h-[34px] !px-[10px] !text-[12.5px]">Copy</button>
}

function ProductCard({ p, on, onToggle }: { p: AbProduct; on: boolean; onToggle: () => void }) {
  const max = Math.max(1, ...p.sizes.map(s => s.q))
  const done = !!p.hasCopy
  return (
    <article className={`k-card flex min-w-0 flex-col gap-2.5 p-2 ${on ? 'on' : ''}`}>
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.image ? <img src={cdnImg(p.image, 360)} alt={p.title} className="block aspect-[3/4] w-full rounded-[14px] object-cover" /> : <span className="block aspect-[3/4] w-full rounded-[14px] bg-[var(--k-chip-bg)]" />}
        {done
          ? <span className="absolute right-2 top-2 rounded-full border border-[var(--k-line-2)] bg-[var(--k-paper)] px-2 py-1 text-[11px] font-extrabold text-[var(--k-green)]">Copy exists</span>
          : (
            <button
              type="button" onClick={onToggle} aria-pressed={on} aria-label={`${on ? 'Unselect' : 'Select'} ${p.title}`}
              className={`absolute right-2 top-2 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[12px] border-[1.5px] ${on ? 'border-[var(--k-ink)] bg-[#F0C61E]' : 'border-[var(--k-sand)] bg-[var(--k-paper)]'}`}
            >
              {on && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#161513" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
            </button>
          )}
      </div>
      <div className="flex min-w-0 flex-col gap-1 px-1">
        <span className="flex flex-wrap items-center gap-1.5">{p.code && <IdChip>{p.code}</IdChip>}<Status tone={p.status === 'ACTIVE' ? 'ok' : 'muted'}>{p.status === 'ACTIVE' ? 'Active' : p.status.charAt(0) + p.status.slice(1).toLowerCase()}</Status></span>
        <span className="text-[14px] font-extrabold leading-[1.3] max-sm:text-[13px]">{p.title}</span>
        <span className="text-[12.5px] tabular-nums text-[var(--k-ink-3)]"><b className="text-[var(--k-ink)]">{rupees(p.price)}</b> · {p.stock.toLocaleString('en-IN')} in stock</span>
        <span className="truncate font-[family-name:var(--k-mono)] text-[11px] text-[var(--k-brown)]" title={`/products/${abHandle(p.handle)}`}>B · /products/{abHandle(p.handle)}</span>
      </div>
      {p.sizes.length > 0 && (
        <div className="grid items-end gap-1 px-1 pb-1" style={{ gridTemplateColumns: `repeat(${p.sizes.length}, minmax(0, 1fr))` }} aria-label="Stock per size">
          {p.sizes.map((s, j) => (
            <span key={`${s.n}-${j}`} className="flex min-w-0 flex-col items-center gap-0.5" title={`${s.n}: ${s.q}`}>
              <span className="font-[family-name:var(--k-mono)] text-[10px] text-[var(--k-ink-2)] max-sm:hidden">{s.q}</span>
              <span className="flex h-[30px] w-full items-end overflow-hidden rounded-[6px] bg-[var(--k-chip-bg)]">
                <span className="k-grow block w-full" style={{ height: `${Math.max(8, Math.round((s.q / max) * 100))}%`, background: 'linear-gradient(180deg, #F0C61E, #C9A882)', animationDelay: `${j * 60}ms` }} />
              </span>
              <span className="text-[10px] font-extrabold">{s.n}</span>
            </span>
          ))}
        </div>
      )}
    </article>
  )
}

/** The A-vs-B facts are the same for every product, so they show once instead of on each card. */
function CompareCard() {
  return (
    <Panel glyph="copy" title="What changes on B" sub="Same for every product below" className="flex flex-col gap-3 [&>.k-phead]:mb-0">
      <div className="k-cmp">
        <span className="h" /><span className="h">A · Original</span><span className="h">B · Copy</span>
        <span className="l">Link</span><span className="font-[family-name:var(--k-mono)] !text-[11.5px]">/products/&lt;handle&gt;</span><span className="b font-[family-name:var(--k-mono)] !text-[11.5px]">/products/&lt;handle&gt;-2</span>
        <span className="l">Template</span><span>Default product</span><span className="b">PDP v2</span>
        <span className="l">Shows on</span><span>Shop pages, collections, search</span><span className="b">Its own link only</span>
        <span className="l">Channels</span><span>All</span><span className="b">{CHANNELS_B}</span>
        <span className="l">Reviews</span><span>Its own</span><span className="b">Same as A</span>
        <span className="l">Price</span><span>Same</span><span className="b">Same as A</span>
        <span className="l">Stock</span><span>Live</span><span className="b">Copied from A, kept equal</span>
      </div>
    </Panel>
  )
}

/** Duplicate → A/B test copy: find products by SKU code, preview what each hidden -2 copy gets,
 *  create them after a confirm, then hand over the A and B links. Owns its own state. */
export function AbCopyView({ onHero }: { onHero: (p: { image: string | null; title: string } | null) => void }) {
  const toast = useToast()
  const [field, setField] = useState<'sku' | 'title'>('sku')
  const [codes, setCodes] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [products, setProducts] = useState<AbProduct[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState(false)
  const [creating, setCreating] = useState(false)
  const [results, setResults] = useState<AbCopyResult[]>([])
  // copies that already exist on the store (tagged ab-hide), loaded when the page opens
  const [live, setLive] = useState<AbCopyRow[] | null>(null)

  const loadLive = useCallback(async () => {
    try {
      const res = await fetch('/api/shopify/ab-copies')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not load A/B tests')
      setLive(data.copies as AbCopyRow[])
    } catch (e) {
      setLive([])
      toast.show(e instanceof Error ? e.message : 'Could not load A/B tests', { tone: 'error' })
    }
  }, [toast])

  useEffect(() => { void loadLive() }, [loadLive])
  useEffect(() => {
    // hero shows a live test until a search picks products
    if (!products.length && live?.length) onHero({ image: live[0].copy.image, title: live[0].copy.title })
  }, [live, products.length, onHero])

  const chosen = products.filter(p => selected.has(p.gid))
  const n = selected.size

  const addCodes = (raw: string) => {
    const add = raw.split(/[\s,]+/).map(s => s.trim()).filter(Boolean)
    if (add.length) setCodes(c => [...new Set([...c, ...(field === 'sku' ? add.map(a => a.toUpperCase()) : add)])])
    setDraft('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); find() }
    else if (e.key === ',' || e.key === ' ') { e.preventDefault(); addCodes(draft) }
    else if (e.key === 'Backspace' && !draft && codes.length) setCodes(c => c.slice(0, -1))
  }

  const find = async () => {
    const values = [...new Set([...codes, ...draft.split(/[\s,]+/).map(s => s.trim()).filter(Boolean)])]
    if (draft) addCodes(draft)
    if (!values.length) { toast.show('Add at least one code', { tone: 'error' }); return }
    setLoading(true)
    try {
      const res = await fetch('/api/shopify/ab-copies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'lookup', field, values }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Search failed')
      setProducts(data.products)
      const active = (data.products as AbProduct[]).filter(p => p.status === 'ACTIVE' && !p.hasCopy)
      setSelected(new Set(active.map(p => p.gid)))
      onHero(active[0] ?? data.products[0] ?? null)
      if (!data.products.length) toast.show('No products found', { tone: 'error' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  const toggle = (gid: string) => {
    const next = new Set(selected)
    if (next.has(gid)) next.delete(gid)
    else next.add(gid)
    setSelected(next)
    onHero(products.find(p => next.has(p.gid)) ?? products[0] ?? null)
  }

  const create = async () => {
    setConfirm(false)
    setCreating(true)
    try {
      const res = await fetch('/api/shopify/duplicate-products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ab', productIds: [...selected] }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'A/B copy failed')
      const rs = data.results as AbCopyResult[]
      setResults(prev => [...rs, ...prev.filter(p => !rs.some(r => r.gid === p.gid))])
      const ok = rs.filter(r => r.ok).length
      if (ok) {
        void celebrateSuccess()
        setSelected(new Set())
        void loadLive()
      }
      toast.show(`${ok} of ${rs.length} A/B copies created`, { tone: ok === rs.length ? 'success' : 'error' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'A/B copy failed', { tone: 'error' })
    } finally {
      setCreating(false)
    }
  }

  const made = results.filter(r => r.ok)
  const failed = results.filter(r => !r.ok)
  const productOf = (gid: string) => products.find(p => p.gid === gid)
  // one row per copy: this visit's results first (they carry stock + warnings), then the rest of the store's copies
  type Row = { key: string; title: string; image: string | null; originalUrl: string | null; copyUrl: string; result?: AbCopyResult }
  const rows: Row[] = made.map(r => ({ key: r.copyUrl, title: r.title, image: productOf(r.gid)?.image ?? null, originalUrl: r.originalUrl, copyUrl: r.copyUrl, result: r }))
  for (const l of live ?? []) if (!rows.some(r => r.copyUrl === l.copyUrl)) rows.push({ key: l.copyUrl, title: l.copy.title, image: l.copy.image, originalUrl: l.originalUrl, copyUrl: l.copyUrl })
  const allLinks = rows.map(r => `${r.title}\nA: ${r.originalUrl ?? '(original not found)'}\nB: ${r.copyUrl}`).join('\n\n')

  return (
    <>
      <section className="k-panel flex flex-wrap items-center gap-[10px]" aria-label="Find products by SKU code">
        <span className="k-chip max-sm:hidden"><Glyph kind="search" size={22} /></span>
        <KSelect value={field} onChange={e => setField(e.target.value as 'sku' | 'title')} aria-label="Search by">
          <option value="sku">SKU code</option>
          <option value="title">Title</option>
        </KSelect>
        <label className="k-search !min-h-[42px] flex-wrap !gap-2 !px-[10px] !py-[6px]" style={{ flex: '1 1 220px' }}>
          {codes.map(c => (
            <button key={c} type="button" onClick={() => setCodes(cs => cs.filter(x => x !== c))} aria-label={`Remove ${c}`} className="k-id inline-flex cursor-pointer items-center gap-1 !border-[var(--k-y-line)] !bg-[var(--k-cream-3)]">
              {c} <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}
          <input
            type="text" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={onKey} onBlur={() => draft && addCodes(draft)}
            aria-label={field === 'sku' ? 'SKU codes' : 'Title words'} placeholder={field === 'sku' ? 'Add a code…' : 'Add a word…'}
            className="!min-w-[90px] !text-[13.5px] focus-visible:!outline-none"
          />
        </label>
        <button type="button" onClick={find} disabled={loading} aria-busy={loading} className="k-btn k-btn--y max-sm:flex-1">{loading ? 'Finding…' : 'Find'}</button>
      </section>

      {products.length > 0 && (
        <>
          <div className="flex items-center gap-[10px]">
            <span className="k-cap">{products.length} product{products.length === 1 ? '' : 's'} · one A/B pair each</span>
            <span className="h-px flex-1 bg-[var(--k-line-3)]" />
            <span className="text-[12.5px] font-bold tabular-nums">{n} selected</span>
          </div>
          <CompareCard />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
            {products.map(p => <ProductCard key={p.gid} p={p} on={selected.has(p.gid)} onToggle={() => toggle(p.gid)} />)}
          </div>
        </>
      )}

      <div className="flex flex-wrap items-start gap-[18px]">
        {products.length > 0 && (
          <Panel glyph="tag" title="Tags on the copies" sub="Tags place a product on shop pages. The copies keep only tags that drive offers on the PDP." actions={<Status tone="warn">Proposed</Status>} className="flex min-w-0 flex-col gap-[14px] [&>.k-phead]:mb-0" style={{ flex: '999 1 520px' }}>
            {(chosen.length ? chosen : products).map(p => {
              const t = computeAbTags(p.tags)
              const more = t.remove.length - SHOWN_REMOVED
              return (
                <div key={p.gid} className="flex flex-col gap-2 rounded-[14px] border border-[var(--k-line-4)] bg-[var(--k-paper)] p-3">
                  <span className="flex flex-wrap items-center gap-2">{p.code && <IdChip>{p.code}</IdChip>}<span className="text-[12.5px] text-[var(--k-ink-3)]">keeps <b className="text-[var(--k-ink)]">{t.final.length}</b> of {p.tags.length}</span></span>
                  <span className="flex flex-wrap gap-1.5">
                    <span className="k-tg k-tg--add">+ ab-hide</span>
                    {t.keep.map(k => <span key={k} className="k-tg k-tg--keep">{k}</span>)}
                    {t.remove.slice(0, SHOWN_REMOVED).map(k => <span key={k} className="k-tg k-tg--rm">{k}</span>)}
                    {more > 0 && <span className="k-tg k-tg--rm !no-underline">+ {more} search-keyword tags removed</span>}
                  </span>
                </div>
              )
            })}
            <span className="text-[12.5px] text-[var(--k-mute)]">Final keep list is confirmed after the tag check (offers, Fly Bundles, BUY2 card, discounts).</span>
          </Panel>
        )}

        <Panel glyph="check" title="What Lister does" sub="For each selected product" className="flex min-w-0 flex-col gap-3 [&>.k-phead]:mb-0" style={{ flex: '1 1 320px' }}>
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[26px_minmax(0,1fr)] items-start gap-[10px]">
                <span className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full border-[1.5px] border-[var(--k-y-line)] bg-[var(--k-cream-3)] text-[11.5px] font-extrabold">{i + 1}</span>
                <span className="flex flex-col gap-0.5 text-[13px]"><b>{t}</b><span className="text-[12px] text-[var(--k-mute)]">{d}</span></span>
              </li>
            ))}
          </ol>
          <div className="rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-3 py-[10px] text-[12.5px] text-[var(--k-ink-3)]">Writes to Shopify. Lister asks you to confirm before it starts.</div>
        </Panel>
      </div>

      {failed.length > 0 && (
        <div role="alert" className="space-y-1 rounded-[14px] px-4 py-3 text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <p className="font-bold">{failed.length} not created</p>
          <ul className="list-inside list-disc text-xs">{failed.map(r => <li key={r.gid}>{r.title}: {r.errors.join('; ')}</li>)}</ul>
        </div>
      )}

      {(rows.length > 0 || live === null) && (
        <Panel glyph="check" title="Live A/B tests" sub={live === null && !rows.length ? 'Loading the A/B copies on the store…' : `${rows.length} A/B ${rows.length === 1 ? 'copy' : 'copies'} · give the A and B links to the ads team. Stock on B follows A.`} className="k-panel--ok flex flex-col gap-[14px] [&>.k-phead]:mb-0" actions={rows.length ? <CopyAllBtn text={allLinks} /> : undefined}>
          {rows.map(r => {
            const res = r.result
            return (
              <div key={r.key} className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 rounded-[16px] border border-[color-mix(in_srgb,var(--k-green)_18%,var(--k-line-4))] bg-[var(--k-paper)] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.image ? <img src={cdnImg(r.image, 56)} alt="" className="h-[74px] w-14 rounded-[10px] object-cover" /> : <span className="h-[74px] w-14 rounded-[10px] bg-[var(--k-chip-bg)]" />}
                <div className="flex min-w-0 flex-col gap-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="text-[14px]">{r.title}</b>
                    {res
                      ? (res.errors.length
                        ? <Status tone="warn">Created with {res.errors.length} warning{res.errors.length === 1 ? '' : 's'}</Status>
                        : <Status tone="ok">Stock in sync{res.stock ? ` · ${res.stock.matched} of ${res.stock.total} sizes` : ''}</Status>)
                      : (r.originalUrl ? <Status tone="ok">Stock follows A nightly</Status> : <Status tone="warn">Original not found</Status>)}
                  </span>
                  {([['A', r.originalUrl, 'k-tg'], ['B', r.copyUrl, 'k-tg k-tg--add']] as const).map(([tag, url, cls]) => url && (
                    <span key={tag} className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className={cls}>{tag}</span>
                      <a href={url} target="_blank" rel="noopener noreferrer" className="min-w-0 font-[family-name:var(--k-mono)] text-[12px] text-[var(--k-brown)] [overflow-wrap:anywhere]" style={{ flex: '1 1 260px' }}>{url.replace(/^https:\/\//, '')}</a>
                      <CopyBtn text={url} label={`Copy ${tag} link for ${r.title}`} />
                    </span>
                  ))}
                  {res && res.errors.length > 0 && <ul className="list-inside list-disc text-[12px] text-[var(--k-mute)]">{res.errors.map(e => <li key={e}>{e}</li>)}</ul>}
                </div>
              </div>
            )
          })}
        </Panel>
      )}

      {n > 0 && (
        <div className="sticky bottom-4 z-10 mx-auto flex w-fit max-w-full items-center gap-[14px] rounded-[16px] border border-[var(--k-line-hover)] bg-[var(--k-paper)] py-2 pl-[18px] pr-2 shadow-[0_18px_36px_-18px_rgba(140,90,43,.55)]">
          <span className="whitespace-nowrap text-[14px] font-bold">
            <span className="mr-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#161513] px-1.5 font-extrabold text-[#F0C61E]">{n}</span>
            selected
          </span>
          <button type="button" onClick={() => setSelected(new Set())} className="k-btn !border-transparent">Clear</button>
          <button type="button" onClick={() => setConfirm(true)} disabled={creating} aria-busy={creating} className="k-btn k-btn--y whitespace-nowrap">
            {creating ? `Creating ${n}…` : `Create ${n} A/B ${n === 1 ? 'copy' : 'copies'}`}
          </button>
        </div>
      )}

      <Modal open={confirm} onClose={() => setConfirm(false)} title="This will write to Shopify — confirm?">
        <p className="mb-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Creates <strong style={{ color: 'var(--text-primary)' }}>{n} A/B {n === 1 ? 'copy' : 'copies'}</strong>: each a hidden -2 twin on PDP v2, on {CHANNELS_B} only, with stock copied per size. Each copy is then turned on.
        </p>
        <div className="mb-5 space-y-1">
          {chosen.slice(0, 4).map(p => (
            <p key={p.gid} className="flex flex-col text-xs" style={{ color: 'var(--text-secondary)' }}>
              <span className="truncate">{p.title}</span>
              <span className="font-[family-name:var(--k-mono)] [overflow-wrap:anywhere]" style={{ color: 'var(--text-tertiary)' }}>/products/{abHandle(p.handle)}</span>
            </p>
          ))}
          {n > 4 && <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>… and {n - 4} more</p>}
        </div>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => setConfirm(false)} className="k-btn">Cancel</button>
          <button type="button" onClick={create} className="k-btn k-btn--y">Yes, create {n}</button>
        </div>
      </Modal>
    </>
  )
}

function CopyAllBtn({ text }: { text: string }) {
  const toast = useToast()
  return (
    <button type="button" className="k-btn" onClick={() => navigator.clipboard.writeText(text).then(() => toast.show('All links copied', { tone: 'success' }), () => toast.show('Could not copy', { tone: 'error' }))}>
      Copy all links
    </button>
  )
}
