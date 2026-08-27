'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, CheckCircle2, Info, Layers, Users } from 'lucide-react'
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

const genderOf = (title: string): GenderKey => {
  const t = title.trim().toLowerCase()
  if (t.startsWith('women')) return 'Women'
  if (t.startsWith('men')) return 'Men'
  if (t.startsWith('unisex')) return 'Unisex'
  return 'Other'
}

const GROUPS: GenderKey[] = ['Women', 'Men', 'Unisex', 'Other']

export default function PdpCategoriesPage() {
  const toast = useToast()
  const [rows, setRows] = useState<CollectionRow[] | null>(null)
  const [q, setQ] = useState('')
  const [onlyOn, setOnlyOn] = useState(false)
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
    const wasOn = row.isCategory || row.legacy
    const next = !wasOn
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
      if (!next && row.legacy) {
        toast.show(`${row.title} is also in the theme's built-in list, so its PDPs may still use it.`, { tone: 'info' })
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Save failed', { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const shown = useMemo(() => {
    if (!rows) return []
    const needle = q.trim().toLowerCase()
    return rows.filter(r =>
      (!onlyOn || r.isCategory || r.legacy) &&
      (needle === '' || r.title.toLowerCase().includes(needle) || r.handle.includes(needle)))
  }, [rows, q, onlyOn])

  const grouped = useMemo(() => {
    const g: Record<GenderKey, CollectionRow[]> = { Women: [], Men: [], Unisex: [], Other: [] }
    shown.forEach(r => g[genderOf(r.title)].push(r))
    return g
  }, [shown])

  const onCount = rows?.filter(r => r.isCategory || r.legacy).length ?? 0

  return (
    <div className="mx-auto max-w-[1480px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
        <p className="mb-4 flex items-start gap-2 text-sm text-[var(--text-mid)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            A product&apos;s PDP takes its FAQ block and breadcrumb from its <b>category collection</b>. Only Women / Men / Unisex
            collections are listed. Ones already wired into the theme are shown <b>on</b> — flip a new one and it works with no theme edit.
          </span>
        </p>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Category collections', value: onCount, icon: CheckCircle2 },
            { label: 'Listed', value: rows?.length ?? '—', icon: Layers },
            { label: 'Women', value: rows?.filter(r => genderOf(r.title) === 'Women').length ?? '—', icon: Users },
            { label: 'Men', value: rows?.filter(r => genderOf(r.title) === 'Men').length ?? '—', icon: Users },
          ].map(s => (
            <div key={s.label} className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-3">
              <p className="text-xs text-[var(--text-mid)]">{s.label}</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-mid)]" aria-hidden="true" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search collections…"
              className="w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] py-2.5 pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          </label>
          <label className="flex items-center gap-2 whitespace-nowrap text-sm">
            <input type="checkbox" checked={onlyOn} onChange={e => setOnlyOn(e.target.checked)} className="h-4 w-4" />
            Only category collections
          </label>
        </div>
      </section>

      {!rows ? (
        <div className="flex justify-center py-14"><Spinner /></div>
      ) : shown.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-5">
          <EmptyState title="No collections" hint="Nothing matches that search." />
        </section>
      ) : (
        GROUPS.filter(g => grouped[g].length > 0).map(g => (
          <section key={g} className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold">{g}</h2>
              <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-bold tabular-nums">
                {grouped[g].filter(r => r.isCategory || r.legacy).length} / {grouped[g].length} on
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
              {grouped[g].map(r => {
                const on = r.isCategory || r.legacy
                return (
                  <li
                    key={r.id}
                    className={`flex items-center gap-3 rounded-xl border p-3 ${on ? 'border-[var(--success-mid)] bg-[var(--bg-page-alt)]' : 'border-[var(--border-soft)]'}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{r.title}</p>
                      <p className="truncate text-xs text-[var(--text-mid)]">
                        /{r.handle} · {r.productsCount} products
                        {r.legacy && !r.isCategory && <span className="ml-1 text-[var(--success-mid)]">· in theme list</span>}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggle(r)}
                      disabled={busy !== null}
                      aria-pressed={on}
                      aria-label={`${on ? 'Disable' : 'Enable'} ${r.title}`}
                      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-[var(--success-mid)]' : 'bg-[var(--bg-muted)]'} disabled:opacity-50`}
                    >
                      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
