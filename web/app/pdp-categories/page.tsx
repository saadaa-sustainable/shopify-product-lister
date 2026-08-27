'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, CheckCircle2, Info } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'

interface CollectionRow {
  id: string
  title: string
  handle: string
  productsCount: number
  isCategory: boolean
}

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
    setBusy(row.id)
    const next = !row.isCategory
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

  const shown = useMemo(() => {
    if (!rows) return []
    const needle = q.trim().toLowerCase()
    return rows.filter(r =>
      (!onlyOn || r.isCategory) &&
      (needle === '' || r.title.toLowerCase().includes(needle) || r.handle.includes(needle)))
  }, [rows, q, onlyOn])

  const onCount = rows?.filter(r => r.isCategory).length ?? 0

  return (
    <div className="mx-auto max-w-[1480px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
        <p className="mb-3 flex items-start gap-2 text-sm text-[var(--text-mid)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            A product&apos;s PDP takes its FAQ block and breadcrumb from its <b>category collection</b>. Turn a collection on here
            and it becomes that category for every product in it — no theme edit needed. Collections left off fall back to the
            theme&apos;s existing title list, so nothing changes until you flip one.
          </span>
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-mid)]" aria-hidden="true" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search collections…"
              className="w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] py-2 pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyOn} onChange={e => setOnlyOn(e.target.checked)} className="h-4 w-4" />
            Only category collections
          </label>
          <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-bold tabular-nums">
            {onCount} on{rows ? ` · ${rows.length} total` : ''}
          </span>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4 sm:p-5">
        {!rows ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : shown.length === 0 ? (
          <EmptyState title="No collections" hint="Nothing matches that search." />
        ) : (
          <ul className="divide-y divide-[var(--border-soft)]">
            {shown.map(r => (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {r.title}
                    {r.isCategory && <CheckCircle2 className="ml-1.5 inline h-4 w-4 text-[var(--success-mid)]" aria-hidden="true" />}
                  </p>
                  <p className="truncate text-xs text-[var(--text-mid)]">/{r.handle} · {r.productsCount} products</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggle(r)}
                  disabled={busy !== null}
                  aria-pressed={r.isCategory}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${r.isCategory ? 'bg-[var(--success-mid)]' : 'bg-[var(--bg-muted)]'} disabled:opacity-50`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${r.isCategory ? 'left-[22px]' : 'left-0.5'}`} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
