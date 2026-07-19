'use client'

import { useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { cdnImg } from '@/lib/cdn'

export interface PickedProduct { id: string; title: string; image: string | null }

interface Props {
  selected: PickedProduct[]
  onChange: (next: PickedProduct[]) => void
}

export function ProductGrid({ products, onRemove }: { products: PickedProduct[]; onRemove?: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {products.map(p => (
        <article key={p.id} className="overflow-hidden rounded-xl border" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)' }}>
          <div className="relative aspect-[3/4]" style={{ background: 'var(--bg-muted)' }}>
            {p.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cdnImg(p.image, 240)} alt={p.title} loading="lazy" decoding="async" className="h-full w-full object-contain" />
            ) : (
              <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--text3)' }}>No image</div>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(p.id)}
                aria-label={`Remove ${p.title}`}
                className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-lg border shadow-sm transition-colors hover:bg-[var(--error-bg)]"
                style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', color: 'var(--error-text)' }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="line-clamp-2 min-h-14 px-3 py-2.5 text-sm font-medium leading-tight" style={{ color: 'var(--text)' }}>{p.title}</p>
        </article>
      ))}
    </div>
  )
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
      const prods = (data.products ?? []).map((p: { id: string; title: string; image: string | null }) => ({
        id: `gid://shopify/Product/${p.id}`,
        title: p.title,
        image: p.image,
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
    <div className="space-y-3">
      <div className="flex gap-2">
        <Input
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
          placeholder="Search products by title…"
          aria-label="Search products by title"
        />
        <Button type="button" variant="secondary" onClick={search} loading={loading} className="shrink-0">
          Search
        </Button>
      </div>

      {error && (
        <p className="text-xs" style={{ color: 'var(--error-text)' }} role="alert">{error}</p>
      )}

      {results.length > 0 && (
        <div className="max-h-64 overflow-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
          {results.map(p => (
            <button key={p.id} type="button" onClick={() => add(p)} className="flex w-full items-center gap-3 border-b px-3 py-2.5 text-left text-sm transition-colors last:border-b-0 hover:bg-[var(--bg-muted)]" style={{ color: 'var(--text)', borderColor: 'var(--border)' }}>
              <span className="flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md" style={{ background: 'var(--bg-muted)' }}>
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={cdnImg(p.image, 48)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
                ) : (
                  <Search className="h-4 w-4" style={{ color: 'var(--text3)' }} aria-hidden="true" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {selected.length > 0 && (
        <ProductGrid products={selected} onRemove={remove} />
      )}

      {selected.length === 0 && results.length === 0 && (
        <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center" style={{ borderColor: 'var(--border-mid)' }}>
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>
            <Search className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>Find products to add</p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text3)' }}>Search by product title to build this collection.</p>
        </div>
      )}
    </div>
  )
}
