'use client'

import { useState } from 'react'
import { Button, Input } from '@/components/ui'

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
        <Input
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
          placeholder="Search products by title…"
          aria-label="Search products by title"
        />
        <Button type="button" onClick={search} loading={loading} className="shrink-0">
          Search
        </Button>
      </div>

      {error && (
        <p className="text-xs" style={{ color: 'var(--error-text)' }} role="alert">{error}</p>
      )}

      {results.length > 0 && (
        <div className="rounded-lg border max-h-48 overflow-auto" style={{ borderColor: 'var(--border)' }}>
          {results.map(p => (
            <button key={p.id} type="button" onClick={() => add(p)} className="block w-full text-left px-3 py-2 text-sm transition-colors hover:opacity-80 border-b last:border-b-0" style={{ color: 'var(--text)', borderColor: 'var(--border)' }}>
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
              <button type="button" onClick={() => remove(p.id)} aria-label={`Remove ${p.title}`} className="transition-opacity hover:opacity-70" style={{ color: 'var(--error-text)' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
