'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, RefreshCw, X } from 'lucide-react'
import { CoverRing, PageHero } from '@/components/kit'
import { SearchSuggest } from '@/components/search/SearchSuggest'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { fuzzyMatch } from '@/lib/search/fuzzy'
import { canPair, dealsFor, LOW_STOCK, MAX_PAIRS, pairState, type Bag, type PairState, type VdProduct } from '@/lib/value-deals'
import './value-deals.css'

const API = '/api/value-deals'
const PAGE = 48
const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
const short = (t: string) => t.replace(/^(women|men|unisex)\s+/i, '')
const STATE: Record<PairState, string> = { ok: 'Two pieces ready', low: 'Pair running out', none: 'Needs a pair' }
type Filter = 'all' | 'low' | 'none'

export default function ValueDealsPage() {
  const toast = useToast()
  const [products, setProducts] = useState<VdProduct[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [gender, setGender] = useState<'All' | 'Women' | 'Men'>('All')
  const [filter, setFilter] = useState<Filter>('all')
  const [shown, setShown] = useState(PAGE)
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async (fresh = false) => {
    setBusy(true); setError('')
    try {
      const res = await fetch(API + (fresh ? '?fresh=1' : '')), json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setProducts(json.products)
    } catch (e) { setError(e instanceof Error && e.message ? e.message : 'Could not load the products.') }
    setBusy(false)
  }, [])
  useEffect(() => { void load() }, [load])

  const byId = useMemo(() => new Map((products ?? []).map(p => [p.id, p])), [products])
  const states = useMemo(() => new Map((products ?? []).map(p => [p.id, pairState(p, byId)])), [products, byId])
  const pool = useMemo(() => (products ?? []).filter(p => gender === 'All' || p.gender === gender || p.gender === 'Unisex'), [products, gender])
  const count = useCallback((s: Filter) => (s === 'all' ? pool.length : pool.filter(p => states.get(p.id) === s).length), [pool, states])
  const list = useMemo(() => pool.filter(p => (filter === 'all' || states.get(p.id) === filter) && (!q.trim() || fuzzyMatch(p.title, q))), [pool, filter, states, q])
  const suggestions = useMemo(() => pool.map(p => ({ label: p.title, kind: states.get(p.id) === 'ok' ? `${p.stock} in stock` : STATE[states.get(p.id) ?? 'none'], key: p.id })), [pool, states])
  const total = products?.length ?? 0, paired = total - (products ?? []).filter(p => !p.pairs.length).length
  const ready = [...states.values()].filter(s => s === 'ok').length
  const open = openId ? byId.get(openId) : undefined

  async function save(id: string, pairs: string[]) {
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, pairs }) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || 'It was not saved.')
    setProducts(ps => (ps ?? []).map(p => (p.id === id ? { ...p, pairs } : p)))
    setOpenId(null)
    toast.show('Saved. The cart shows it within a few minutes.', { tone: 'success' })
  }

  return (
    <div className="vd">
      <PageHero
        glyph="tag" kicker="Cart drawer" title="Value Deals"
        text="When a shopper adds a product, the cart offers two pieces that go with it at the coupon price. Choose those two here."
        actions={<button className="k-btn" type="button" disabled={busy} onClick={() => void load(true)}><RefreshCw size={14} className={busy ? 'spin' : ''} aria-hidden="true" /> Refresh stock</button>}
        art={total ? (
          <div className="vd-rings">
            <CoverRing value={(paired / total) * 100} display={String(paired)} label="have a pair" sub={`of ${total} products`} color="var(--k-tone-green)" />
            <CoverRing value={(ready / total) * 100} display={String(ready)} label="can show two" sub="enough stock today" delayMs={150} />
          </div>
        ) : undefined}
      />

      <div className="vd-bar">
        <SearchSuggest className="vd-search" value={q} onChange={v => { setQ(v); setShown(PAGE) }} onPick={s => { setQ(s.label); setOpenId(s.key ?? null) }} pool={suggestions} placeholder="Find a product, like black linen shirt" />
        <div className="k-seg" role="group" aria-label="Women or men">
          {(['All', 'Women', 'Men'] as const).map(g => <button key={g} type="button" className={gender === g ? 'on' : ''} aria-pressed={gender === g} onClick={() => { setGender(g); setShown(PAGE) }}>{g}</button>)}
        </div>
      </div>
      <div className="vd-tabs" role="group" aria-label="Show">
        {([['all', 'All looks'], ['none', 'Needs a pair'], ['low', 'Pair running out']] as const).map(([id, label]) => (
          <button key={id} type="button" className={filter === id ? 'on' : ''} aria-pressed={filter === id} onClick={() => { setFilter(id); setShown(PAGE) }}>{label} <b>{products ? count(id) : ''}</b></button>
        ))}
      </div>

      {error && <div className="vd-msg" role="alert"><p>{error}</p><button className="k-btn k-btn--k" type="button" onClick={() => void load()}>Try again</button></div>}
      {!products && !error && <div className="vd-grid" aria-label="Loading">{Array.from({ length: 8 }, (_, i) => <div key={i} className="vd-look vd-sk" />)}</div>}
      {products && !list.length && <div className="vd-msg"><p>{q ? `Nothing matches “${q}”.` : filter === 'none' ? 'Every product has a pair.' : 'No pair is running out.'}</p>{(q || filter !== 'all') && <button className="k-btn" type="button" onClick={() => { setQ(''); setFilter('all') }}>Show all looks</button>}</div>}
      {products && list.length > 0 && <>
        <div className="vd-grid">{list.slice(0, shown).map(p => <Look key={p.id} p={p} byId={byId} state={states.get(p.id) ?? 'none'} onOpen={() => setOpenId(p.id)} />)}</div>
        {list.length > shown && <button className="k-btn vd-more" type="button" onClick={() => setShown(n => n + PAGE)}>Show more ({list.length - shown} left)</button>}
      </>}

      <Modal open={!!open} onClose={() => setOpenId(null)} title={open?.title} width={1000}>
        {open && <Editor key={open.id} item={open} all={products ?? []} byId={byId} onSave={save} />}
      </Modal>
    </div>
  )
}

function Photo({ p, className }: { p: VdProduct | undefined; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return p?.image ? <img className={className} src={p.image} alt={p.title} loading="lazy" decoding="async" /> : <span className={`vd-none ${className ?? ''}`}><Plus size={18} aria-hidden="true" /></span>
}

/** One outfit: the product, and the two pieces the cart offers with it. */
function Look({ p, byId, state, onOpen }: { p: VdProduct; byId: ReadonlyMap<string, VdProduct>; state: PairState; onOpen: () => void }) {
  const live = p.pairs.map(id => byId.get(id)).filter((x): x is VdProduct => !!x)
  const two = [...live].sort((a, b) => Number(b.stock >= LOW_STOCK) - Number(a.stock >= LOW_STOCK)).slice(0, 2)
  return (
    <button type="button" className="vd-look" onClick={onOpen} aria-label={`${p.title}. ${STATE[state]}. Edit`}>
      <span className="vd-trio">
        <Photo p={p} className="vd-main" />
        <span className="vd-plus" aria-hidden="true"><Plus size={15} strokeWidth={2.6} /></span>
        <span className="vd-side">{[0, 1].map(i => <span key={i} className={two[i] && two[i].stock < LOW_STOCK ? 'out' : ''}><Photo p={two[i]} /></span>)}</span>
      </span>
      <span className="vd-cap"><b>{short(p.title)}</b>{state !== 'ok' && <small className={`s-${state}`}>{STATE[state]}</small>}</span>
    </button>
  )
}

const BAGS = [['one', 'Only this'], ['two', '2 pieces'], ['big', '₹2,499+']] as const

function Editor({ item, all, byId, onSave }: { item: VdProduct; all: VdProduct[]; byId: ReadonlyMap<string, VdProduct>; onSave: (id: string, pairs: string[]) => Promise<void> }) {
  const [pairs, setPairs] = useState(item.pairs.filter(id => byId.has(id)))
  const [q, setQ] = useState('')
  const [bagKind, setBagKind] = useState<(typeof BAGS)[number][0]>('one')
  const sizes = Object.keys(item.sizes)
  const [size, setSize] = useState(sizes.find(s => item.sizes[s] > 0) ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const changed = pairs.join() !== item.pairs.join()
  const bag: Bag = bagKind === 'one' ? { pieces: 1, amount: item.price } : bagKind === 'two' ? { pieces: 2, amount: Math.min(2400, item.price + 599) } : { pieces: 2, amount: Math.max(2499, item.price + 999) }
  const { deals, code } = dealsFor(item, all, size, bag, pairs)
  const options = useMemo(() => all.filter(p => canPair(item, p) && p.family !== item.family && !pairs.includes(p.id) && p.stock > 0).map(p => ({ label: p.title, kind: `${p.stock} in stock`, key: p.id })), [all, item, pairs])
  const showing = pairs.filter(id => byId.get(id)!.stock >= LOW_STOCK).slice(0, 2)
  const move = (i: number, by: number) => setPairs(list => { const n = [...list]; [n[i], n[i + by]] = [n[i + by], n[i]]; return n })

  async function submit() {
    if (!window.confirm(`This will write to Shopify — confirm?\n\n${item.title} will show with:\n${pairs.map(id => '• ' + byId.get(id)?.title).join('\n') || '• best sellers (no pair)'}`)) return
    setSaving(true); setError('')
    try { await onSave(item.id, pairs) } catch (e) { setError(e instanceof Error ? e.message : 'It was not saved.'); setSaving(false) }
  }

  return (
    <div className="vd-ed">
      <div className="vd-left">
        <p className="vd-lead">The first two in stock go in the cart. The others wait as backup.</p>
        <ol className="vd-pairs">
          {pairs.map((id, i) => { const p = byId.get(id)!; const out = p.stock < LOW_STOCK; return (
            <li key={id} className={out ? 'out' : ''}>
              <Photo p={p} />
              <span><b>{short(p.title)}</b><small>{out ? (p.stock ? `Only ${p.stock} left, skipped` : 'Sold out, skipped') : <><i className={showing.includes(id) ? 'on' : ''}>{showing.includes(id) ? 'In the cart' : 'Backup'}</i> {p.stock} in stock</>}</small></span>
              <span className="vd-acts">
                <button type="button" aria-label={`Move ${p.title} up`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
                <button type="button" aria-label={`Move ${p.title} down`} disabled={i === pairs.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
                <button type="button" aria-label={`Remove ${p.title}`} onClick={() => setPairs(list => list.filter(x => x !== id))}><X size={15} /></button>
              </span>
            </li>
          ) })}
        </ol>
        {pairs.length < MAX_PAIRS
          ? <SearchSuggest className="vd-search" value={q} onChange={setQ} onPick={s => { setPairs(list => [...list, s.key!]); setQ('') }} pool={options} placeholder={pairs.length ? 'Add another piece' : 'Add the first piece, like white wide leg pant'} />
          : <p className="vd-lead">{MAX_PAIRS} is the most one product can have. Remove one to add another.</p>}
        {error && <p className="vd-err" role="alert">{error}</p>}
        <div className="vd-foot">
          <button className="k-btn k-btn--k" type="button" disabled={!changed || saving} onClick={() => void submit()}>{saving ? 'Saving…' : 'Save to Shopify'}</button>
          {changed && !saving && <button className="k-btn" type="button" onClick={() => setPairs(item.pairs.filter(id => byId.has(id)))}>Undo</button>}
        </div>
      </div>
      <div className="vd-right">
        <div className="vd-ctrl">
          <div className="vd-f"><span>Bag holds</span><div className="k-seg" role="group" aria-label="Bag holds">{BAGS.map(([id, label]) => <button key={id} type="button" className={bagKind === id ? 'on' : ''} aria-pressed={bagKind === id} onClick={() => setBagKind(id)}>{label}</button>)}</div></div>
          {sizes.length > 0 && <label className="vd-f"><span>Size</span><select className="k-field" value={size} onChange={e => setSize(e.target.value)}>{sizes.map(s => <option key={s}>{s}</option>)}</select></label>}
        </div>
        <div className="vd-phone" aria-label="How it looks in the cart">
          <div className="vd-item"><Photo p={item} /><span><b>{item.title}</b><em>{money(item.price)}</em>{size && <i>Size {size}</i>}</span></div>
          <div className="vd-block">
            <div className="vd-hd"><strong>Value Deals</strong>{code && <span>Use code: <b>{code}</b></span>}</div>
            <div className="vd-rail">
              {deals.map(d => { const off = d.product.mrp > d.product.price ? Math.round((1 - d.product.price / d.product.mrp) * 100) : 0; return (
                <div key={d.product.id} className="vd-card">
                  <Photo p={d.product} />
                  <div>
                    <small>{d.why}{d.code && d.code !== code && <> · <b>{d.code}</b></>}</small>
                    <p>{d.product.title}</p>
                    <span className="vd-pr"><em>{money(d.product.price - d.cut)}</em><s>{money(d.cut ? d.product.price : d.product.mrp)}</s>{(d.cut > 0 || off > 0) && <i>{d.cut ? `${money(d.cut)} OFF` : `${off}% OFF`}</i>}</span>
                    <span className="vd-add">+ Add</span>
                  </div>
                </div>
              ) })}
              {!deals.length && <p className="vd-lead">Nothing is in stock in this size.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
