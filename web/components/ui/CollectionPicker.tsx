'use client'

import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'

/**
 * Search-as-you-type collection picker. Value is the collection HANDLE — what nav links,
 * metafields and templates key on — while the search runs against titles and handles via
 * GET /api/shopify/collections?q=.
 */

interface CollectionHit {
  id: string
  title: string
  handle: string
  image: string | null
  productsCount: number
}

interface Props {
  value: string
  onChange: (handle: string) => void
  disabled?: boolean
  placeholder?: string
  className?: string
  /** Search address, called with ?q=. Default: the collections search of the whole Lister. */
  endpoint?: string
}

export function CollectionPicker({ value, onChange, disabled, placeholder = 'Search collections…', className, endpoint = '/api/shopify/collections' }: Props) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<CollectionHit[]>([])
  const [busy, setBusy] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const seqRef = useRef(0)

  // Close on outside click.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Debounced search; stale responses are dropped so fast typing cannot reorder results.
  useEffect(() => {
    if (!open) return
    const seq = ++seqRef.current
    setBusy(true)
    const t = setTimeout(() => {
      fetch(`${endpoint}?q=${encodeURIComponent(q)}`)
        .then(r => r.json())
        .then(j => {
          if (seqRef.current !== seq) return
          setHits((j.collections ?? []) as CollectionHit[])
        })
        .catch(() => { if (seqRef.current === seq) setHits([]) })
        .finally(() => { if (seqRef.current === seq) setBusy(false) })
    }, 250)
    return () => clearTimeout(t)
  }, [q, open, endpoint])

  const inputClass =
    'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => { setQ(''); setOpen(true) }}
        className={`${inputClass} flex items-center justify-between gap-2 text-left disabled:opacity-60 ${className ?? ''}`}
      >
        <span className={value ? '' : 'text-[var(--text-tertiary)]'}>{value || placeholder}</span>
        <Search className="h-4 w-4 shrink-0 text-[var(--text-mid)]" aria-hidden="true" />
      </button>
    )
  }

  return (
    <div ref={rootRef} className={`relative ${className ?? ''}`}>
      <div className="relative">
        <input
          autoFocus
          className={`${inputClass} pr-8`}
          value={q}
          placeholder={placeholder}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
        />
        <button type="button" onClick={() => setOpen(false)}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-mid)]">
          <X className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </button>
      </div>
      <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] py-1 shadow-lg">
        {busy && <li className="px-3 py-2 text-center"><Spinner /></li>}
        {!busy && hits.length === 0 && (
          <li className="px-3 py-2 text-sm text-[var(--text-mid)]">No collections match “{q}”</li>
        )}
        {hits.map(c => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => { onChange(c.handle); setOpen(false) }}
              className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-[var(--brand-tint)] ${c.handle === value ? 'bg-[var(--bg-page-alt)]' : ''}`}
            >
              {c.image
                ? <img src={c.image} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
                : <span className="h-8 w-8 shrink-0 rounded-md bg-[var(--bg-muted)]" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{c.title}</span>
                <span className="block truncate text-xs text-[var(--text-mid)]">/{c.handle} · {c.productsCount} products</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
