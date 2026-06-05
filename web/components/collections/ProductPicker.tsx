'use client'

import { useState } from 'react'

export interface PickedProduct { id: string; title: string }

interface Props {
  selected: PickedProduct[]
  onChange: (next: PickedProduct[]) => void
}

export default function ProductPicker({ selected, onChange }: Props) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<PickedProduct[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function search() {
    if (!q.trim()) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/shopify/search-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: [{ field: 'title', operator: 'contains_all', value: q.trim() }] }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Search failed')
      // search-products returns numeric id; map to full GID for collection mutations
      const prods = (data.products ?? []).map((p: { id: string; title: string }) => ({
        id: `gid://shopify/Product/${p.id}`,
        title: p.title,
      }))
      setResults(prods)
    } catch (e) {
      setResults([])
      setError(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setLoading(false)
    }
  }

  function add(p: PickedProduct) {
    if (selected.some(s => s.id === p.id)) return
    onChange([...selected, p])
  }
  function remove(id: string) {
    onChange(selected.filter(s => s.id !== id))
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
          placeholder="Search products by title…"
          className="flex-1 px-3 py-2 rounded-lg border text-sm"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
        />
        <button type="button" onClick={search} disabled={loading} className="px-3 py-2 rounded-lg text-white text-sm font-semibold" style={{ background: 'var(--accent)', opacity: loading ? 0.6 : 1 }}>
          {loading ? '…' : 'Search'}
        </button>
      </div>

      {error && (
        <p className="text-xs" style={{ color: 'var(--error)' }}>{error}</p>
      )}

      {results.length > 0 && (
        <div className="rounded-lg border max-h-48 overflow-auto" style={{ borderColor: 'var(--border)' }}>
          {results.map(p => (
            <button key={p.id} type="button" onClick={() => add(p)} className="block w-full text-left px-3 py-2 text-sm hover:opacity-80 border-b" style={{ color: 'var(--text)', borderColor: 'var(--border)' }}>
              + {p.title}
            </button>
          ))}
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map(p => (
            <span key={p.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs" style={{ background: 'var(--surface2)', color: 'var(--text2)' }}>
              {p.title}
              <button type="button" onClick={() => remove(p.id)} style={{ color: 'var(--error)' }}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
