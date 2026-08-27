'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, CheckCircle2, Info, Sparkles } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'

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
const NEW_COUNT = 8

export default function PdpCategoriesPage() {
  const toast = useToast()
  const [rows, setRows] = useState<CollectionRow[] | null>(null)
  const [q, setQ] = useState('')
  const [gender, setGender] = useState<GenderFilter>('All')
  const [state, setState] = useState<StateFilter>('all')
  const [busy, setBusy] = useState<string | null>(null)

  const load = () => {
    setRows(null)
    fetch('/api/shopify/pdp-categories')
      .then(r => r.json())
      .then(j => { if (j.collections) setRows(j.collections); else throw new Error(j.error || 'Load failed') })
      .catch(e => toast.show(e instanceof Error ? e.message : 'Load failed', { tone: 'error' }))
  }
  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (row: CollectionRow) => {
    const next = !(row.isCategory || row.legacy)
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

  const isOn = (r: CollectionRow) => r.isCategory || r.legacy

  const filtered = useMemo(() => {
    if (!rows) return []
    const needle = q.trim().toLowerCase()
    return rows.filter(r =>
      (gender === 'All' || genderOf(r.title) === gender) &&
      (state === 'all' || (state === 'on' ? isOn(r) : !isOn(r))) &&
      (needle === '' || r.title.toLowerCase().includes(needle) || r.handle.includes(needle)))
  }, [rows, q, gender, state])

  // API returns newest first — the head of the unfiltered list is "recently created"
  const newest = useMemo(() => (rows ? rows.slice(0, NEW_COUNT) : []), [rows])
  const newestIds = useMemo(() => new Set(newest.map(r => r.id)), [newest])
  const rest = useMemo(() => filtered.filter(r => !newestIds.has(r.id)), [filtered, newestIds])
  const newestShown = useMemo(() => filtered.filter(r => newestIds.has(r.id)), [filtered, newestIds])

  const onCount = rows?.filter(isOn).length ?? 0

  const Card = ({ r }: { r: CollectionRow }) => {
    const on = isOn(r)
    return (
      <li className={`flex items-center gap-2 rounded-xl border p-2.5 ${on ? 'border-[var(--success-mid)] bg-[var(--bg-page-alt)]' : 'border-[var(--border-soft)]'}`}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold leading-tight">{r.title}</p>
          <p className="truncate text-[11px] text-[var(--text-mid)]">
            {r.productsCount} products{r.legacy && !r.isCategory ? ' · in theme list' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => toggle(r)}
          disabled={busy !== null}
          aria-pressed={on}
          aria-label={`${on ? 'Disable' : 'Enable'} ${r.title}`}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? 'bg-[var(--success-mid)]' : 'bg-[var(--bg-muted)]'} disabled:opacity-50`}
        >
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
        </button>
      </li>
    )
  }

  const Grid = ({ items }: { items: CollectionRow[] }) => (
    <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map(r => <Card key={r.id} r={r} />)}
    </ul>
  )

  return (
    <div className="mx-auto max-w-[1480px] space-y-3 px-2 py-3 sm:px-4 sm:py-4 lg:px-6">
      <section className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-3 sm:p-4">
        <p className="mb-3 flex items-start gap-2 text-[12.5px] leading-snug text-[var(--text-mid)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>PDP FAQ + breadcrumb come from a product&apos;s <b>category collection</b>. Newest collections are listed first. Ones already wired into the theme show <b>on</b>.</span>
        </p>

        <div className="mb-3 flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-full bg-[var(--success-bg,#e8f5ee)] px-2.5 py-1 font-bold text-[var(--success-mid)] tabular-nums">{onCount} on</span>
          <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-1 font-bold tabular-nums">{rows?.length ?? '—'} listed</span>
        </div>

        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-mid)]" aria-hidden="true" />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Search collections…"
            className="w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] py-2 pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          />
        </label>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {GENDERS.map(g => (
            <button
              key={g}
              type="button"
              onClick={() => setGender(g)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${gender === g ? 'bg-[var(--brand-primary)] text-[var(--primary-foreground)]' : 'border border-[var(--border-soft)] hover:bg-[var(--bg-muted)]'}`}
            >
              {g}
            </button>
          ))}
          <span className="mx-1 w-px bg-[var(--border-soft)]" aria-hidden="true" />
          {(['all', 'on', 'off'] as StateFilter[]).map(s => (
            <button
              key={s}
              type="button"
              onClick={() => setState(s)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${state === s ? 'bg-[var(--brand-primary)] text-[var(--primary-foreground)]' : 'border border-[var(--border-soft)] hover:bg-[var(--bg-muted)]'}`}
            >
              {s === 'all' ? 'All states' : s}
            </button>
          ))}
        </div>
      </section>

      {!rows ? (
        <div className="flex justify-center py-14"><Spinner /></div>
      ) : filtered.length === 0 ? (
        <section className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4">
          <EmptyState title="No collections" hint="Nothing matches those filters." />
        </section>
      ) : (
        <>
          {newestShown.length > 0 && (
            <section className="rounded-xl border border-[var(--brand-primary)] bg-[var(--bg-white)] p-3 sm:p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[13px] font-bold">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--brand-primary)]" aria-hidden="true" /> Recently created
                </h2>
                <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-bold tabular-nums">
                  {newestShown.filter(isOn).length} / {newestShown.length} on
                </span>
              </div>
              <Grid items={newestShown} />
            </section>
          )}

          {rest.length > 0 && (
            <section className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-3 sm:p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-[13px] font-bold">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--text-mid)]" aria-hidden="true" />
                  {gender === 'All' ? 'All collections' : gender}
                </h2>
                <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-bold tabular-nums">
                  {rest.filter(isOn).length} / {rest.length} on
                </span>
              </div>
              <Grid items={rest} />
            </section>
          )}
        </>
      )}
    </div>
  )
}
