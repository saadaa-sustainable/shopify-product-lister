'use client'

import { useEffect, useMemo, useState } from 'react'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { HistoryButton } from '@/components/history/HistoryButton'
import { CoverRing, PageHero } from '@/components/kit'
import './pdp.css'

interface CollectionRow {
  id: string
  title: string
  handle: string
  productsCount: number
  isCategory: boolean
  legacy: boolean
}

type GenderKey = 'Women' | 'Men' | 'Unisex' | 'Other'
type GenderFilter = 'All' | GenderKey
type StateFilter = 'all' | 'on' | 'off'

const genderOf = (title: string): GenderKey => {
  const t = title.trim().toLowerCase()
  if (t.startsWith('women')) return 'Women'
  if (t.startsWith('men')) return 'Men'
  if (t.startsWith('unisex')) return 'Unisex'
  return 'Other'
}

const GENDERS: GenderFilter[] = ['All', 'Women', 'Men', 'Unisex', 'Other']
const STATES: { id: StateFilter; label: string }[] = [{ id: 'all', label: 'All states' }, { id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]
const NEW_COUNT = 8

const isOn = (r: CollectionRow) => r.isCategory || r.legacy

export default function PdpCategoriesPage() {
  const toast = useToast()
  const [rows, setRows] = useState<CollectionRow[] | null>(null)
  const [q, setQ] = useState('')
  const [gender, setGender] = useState<GenderFilter>('All')
  const [state, setState] = useState<StateFilter>('all')
  const [busy, setBusy] = useState<string | null>(null)
  const [sample, setSample] = useState<{ collection: CollectionRow; title: string; image: string | null } | null>(null)

  const load = () => {
    setRows(null)
    fetch('/api/shopify/pdp-categories')
      .then(r => r.json())
      .then(j => { if (j.collections) setRows(j.collections); else throw new Error(j.error || 'Load failed') })
      .catch(e => toast.show(e instanceof Error ? e.message : 'Load failed', { tone: 'error' }))
  }
  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Hero preview: the newest switched-on collection with products, shown on its best seller.
  const sampleId = rows?.find(r => isOn(r) && r.productsCount > 0)?.id ?? null
  useEffect(() => {
    const from = rows?.find(r => r.id === sampleId)
    if (!from) return
    let live = true
    fetch(`/api/shopify/pdp-categories?sample=${encodeURIComponent(from.id)}`)
      .then(r => r.json())
      .then(j => { if (live && j.product) setSample({ collection: from, title: j.product.title, image: j.product.image }) })
      .catch(() => {})
    return () => { live = false }
  }, [sampleId]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (row: CollectionRow) => {
    const next = !isOn(row)
    setBusy(row.id)
    try {
      const res = await fetch('/api/shopify/pdp-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionId: row.id, title: row.title, on: next }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Save failed')
      setRows(rs => rs ? rs.map(r => (r.id === row.id ? { ...r, isCategory: next } : r)) : rs)
      toast.show(`${row.title} — ${next ? 'set as PDP category' : 'removed'}`, { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Save failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const filtered = useMemo(() => {
    if (!rows) return []
    const needle = q.trim().toLowerCase()
    return rows.filter(r =>
      (gender === 'All' || genderOf(r.title) === gender) &&
      (state === 'all' || (state === 'on' ? isOn(r) : !isOn(r))) &&
      (needle === '' || r.title.toLowerCase().includes(needle) || r.handle.includes(needle)))
  }, [rows, q, gender, state])

  // API returns newest first — the head of the unfiltered list is "recently created"
  const newestIds = useMemo(() => new Set((rows ?? []).slice(0, NEW_COUNT).map(r => r.id)), [rows])
  const sections = [
    { key: 'new', title: 'Recently created', items: filtered.filter(r => newestIds.has(r.id)) },
    { key: 'all', title: gender === 'All' ? 'All collections' : gender, items: filtered.filter(r => !newestIds.has(r.id)) },
  ].filter(s => s.items.length > 0)

  const total = rows?.length ?? 0
  const onCount = rows?.filter(isOn).length ?? 0

  return (
    <div className="flex flex-col gap-6">
      <PageHero
        glyph="toggle"
        kicker="Catalog · PDP categories"
        title="PDP categories"
        text={<>A product&apos;s <b>category collection</b> becomes its breadcrumb and FAQ on the product page. Newest collections are listed first; ones already wired into the theme show on. Each switch saves on its own.</>}
        actions={<HistoryButton area="pdp_categories" title="PDP Categories history" />}
        art={rows ? (
          <div className="pc-art">
            <CoverRing value={total ? (onCount / total) * 100 : 0} display={String(onCount)} label="Switched on" sub={`of ${total} listed`} size={124} />
            {sample && (
              <div className="pc-pdp k-rise">
                <div className="flex gap-2.5 border-b border-[var(--k-line-2)] p-2.5">
                  {sample.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={sample.image} alt="" width={56} height={74} className="h-[74px] w-14 flex-none rounded-[9px] bg-[var(--k-cream-4)] object-contain" />
                    : <span className="h-[74px] w-14 flex-none rounded-[9px] bg-[var(--k-cream-4)]" aria-hidden="true" />}
                  <span className="flex min-w-0 flex-col gap-1.5">
                    <span className="text-[10.5px] leading-[1.4] text-[var(--k-mute)]">Home › <b className="rounded bg-[var(--k-cream-3)] px-[4px] text-[var(--k-brown)]">{sample.collection.title}</b></span>
                    <span className="text-[12px] font-semibold leading-snug">{sample.title}</span>
                  </span>
                </div>
                <div className="flex flex-col gap-1 p-2.5">
                  <span className="k-cap !text-[9.5px]">FAQ + breadcrumb from</span>
                  <span className="text-[11.5px] font-semibold leading-snug">{sample.collection.title}</span>
                  <span className="text-[11px] text-[var(--k-mute)]">{sample.collection.productsCount} products share it</span>
                </div>
              </div>
            )}
          </div>
        ) : undefined}
      />

      <label className="k-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search collections…" aria-label="Search collections" />
      </label>
      <nav className="k-tabs" aria-label="Filters">
        {GENDERS.map(g => (
          <button key={g} type="button" className={gender === g ? 'k-tab on' : 'k-tab'} aria-pressed={gender === g} onClick={() => setGender(g)}>{g}</button>
        ))}
        <span className="mx-1 my-1 w-px flex-none bg-[var(--k-line)]" aria-hidden="true" />
        {STATES.map(s => (
          <button key={s.id} type="button" className={state === s.id ? 'k-tab on' : 'k-tab'} aria-pressed={state === s.id} onClick={() => setState(s.id)}>
            {s.label}{s.id !== 'all' && rows && <span className="opacity-60 tabular-nums">{s.id === 'on' ? onCount : total - onCount}</span>}
          </button>
        ))}
      </nav>

      {!rows ? (
        <div className="flex justify-center py-14"><Spinner /></div>
      ) : filtered.length === 0 ? (
        <section className="k-panel"><EmptyState title="No collections" hint="Nothing matches those filters." /></section>
      ) : sections.map(s => (
        <section key={s.key} className="flex flex-col gap-[10px]" aria-label={s.title}>
          <h2 className="m-0 flex items-center gap-[10px]">
            <span className="k-cap">{s.title}</span>
            <span className="h-px flex-1 bg-[var(--k-line-3)]" />
            <span className="k-count tabular-nums">{s.items.filter(isOn).length} / {s.items.length} on</span>
          </h2>
          <div className="pc-grid">
            {s.items.map(r => {
              const on = isOn(r)
              return (
                <button key={r.id} type="button" role="switch" aria-checked={on} disabled={busy !== null}
                  aria-label={`${on ? 'Disable' : 'Enable'} ${r.title}`}
                  className={on ? 'pc-tg on' : 'pc-tg'} onClick={() => toggle(r)}>
                  <span className="flex min-w-0 flex-1 flex-col gap-[4px]">
                    <span className="text-[13.5px] font-semibold leading-[1.3] [overflow-wrap:anywhere]">{r.title}</span>
                    <span className="text-[12px] text-[var(--k-mute)]">
                      {r.productsCount} products{r.legacy && !r.isCategory ? ' · in theme list' : ''}
                    </span>
                  </span>
                  {busy === r.id
                    ? <span className="flex h-[26px] w-[46px] flex-none items-center justify-center"><Spinner size={16} /></span>
                    : <span className="pc-track" aria-hidden="true"><span className="pc-knob" /></span>}
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
