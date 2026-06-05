'use client'

import { useState, useEffect, useCallback } from 'react'
import type { CollectionSummary } from '@/lib/shopify-client'

interface Props {
  onOpen: (c: { id: string; title: string }) => void
  onCreate: () => void
}

export default function CollectionList({ onOpen, onCreate }: Props) {
  const [q, setQ] = useState('')
  const [type, setType] = useState<'' | 'smart' | 'custom'>('')
  const [items, setItems] = useState<CollectionSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [heading, setHeading] = useState('Newest collections')

  const load = useCallback(async (searchQ: string, searchType: string) => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (searchQ.trim()) params.set('q', searchQ.trim())
      if (searchType) params.set('type', searchType)
      const res = await fetch(`/api/shopify/collections?${params.toString()}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Load failed')
      setItems(data.collections ?? [])
      setHeading(searchQ.trim() || searchType ? 'Results' : 'Newest collections')
    } catch (e) {
      setItems([])
      setError(e instanceof Error ? e.message : 'Load failed')
    } finally {
      setLoading(false)
    }
  }, [])

  // Initial load: newest collections
  useEffect(() => { load('', '') }, [load])

  return (
    <div className="space-y-4">
      {/* Search bar */}
      <div className="rounded-xl sm:rounded-2xl border p-3 sm:p-5" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-sm sm:text-base" style={{ color: 'var(--text)' }}>Collections</h2>
          <button onClick={onCreate} className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold" style={{ background: 'var(--accent)' }}>
            + Create collection
          </button>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') load(q, type) }}
            placeholder="Search by name…"
            className="flex-1 px-3 py-2.5 rounded-lg border text-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          />
          <select
            value={type}
            onChange={e => setType(e.target.value as '' | 'smart' | 'custom')}
            className="px-3 py-2.5 rounded-lg border text-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
            <option value="">All types</option>
            <option value="smart">Smart</option>
            <option value="custom">Manual</option>
          </select>
          <button
            onClick={() => load(q, type)}
            disabled={loading}
            className="px-4 py-2.5 rounded-lg text-white text-sm font-semibold"
            style={{ background: 'var(--accent)', opacity: loading ? 0.6 : 1 }}
          >
            {loading ? 'Searching…' : 'Search'}
          </button>
        </div>
        {(q || type) && (
          <button onClick={() => { setQ(''); setType(''); load('', '') }} className="mt-2 text-xs font-medium" style={{ color: 'var(--accent)' }}>
            ← Show newest
          </button>
        )}
        {error && (
          <div className="mt-3 px-3 py-2 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>{error}</div>
        )}
      </div>

      {/* Results */}
      <h3 className="text-xs font-semibold uppercase tracking-wide px-1" style={{ color: 'var(--text3)' }}>{heading}</h3>
      {!loading && items.length === 0 && (
        <div className="text-center py-10 text-sm" style={{ color: 'var(--text3)' }}>No collections found.</div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map(c => (
          <button
            key={c.id}
            onClick={() => onOpen({ id: c.id, title: c.title })}
            className="text-left rounded-xl border overflow-hidden flex items-center gap-3 p-3 transition hover:opacity-90"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
          >
            {c.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.image} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface2)' }}>🗂️</div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{c.title}</p>
              <p className="text-[11px]" style={{ color: 'var(--text3)' }}>
                <span className="px-1.5 py-0.5 rounded" style={{ background: 'var(--surface2)' }}>{c.isSmart ? 'Smart' : 'Manual'}</span>
                <span className="ml-2">{c.productsCount} products</span>
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
