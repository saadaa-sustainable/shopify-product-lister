'use client'

import { useState, useCallback } from 'react'
import Card from '@/components/ui/Card'

type FilterField = 'tag' | 'title' | 'status' | 'vendor' | 'product_type'
type FilterOperator = 'contains_all' | 'contains_any' | 'equals' | 'not_contains'

interface FilterRule {
  id: string
  field: FilterField
  operator: FilterOperator
  value: string
}

interface Product {
  id: string
  gid: string
  title: string
  status: string
  vendor: string
  productType: string
  tags: string[]
  image: string | null
  variantCount: number
}

const FIELDS: { value: FilterField; label: string }[] = [
  { value: 'tag', label: 'Tag' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'product_type', label: 'Product Type' },
]

const OPERATORS: { value: FilterOperator; label: string }[] = [
  { value: 'contains_all', label: 'contains all of' },
  { value: 'contains_any', label: 'contains any of' },
  { value: 'equals', label: 'equals' },
  { value: 'not_contains', label: 'does not contain' },
]

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

export default function DuplicatePage() {
  const [filters, setFilters] = useState<FilterRule[]>([
    { id: genId(), field: 'tag', operator: 'contains_all', value: '' },
  ])
  const [products, setProducts] = useState<Product[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [duplicateResult, setDuplicateResult] = useState<{ success: number; failed: number } | null>(null)

  const addRule = () => {
    setFilters(f => [...f, { id: genId(), field: 'tag', operator: 'contains_all', value: '' }])
  }

  const removeRule = (id: string) => {
    if (filters.length <= 1) return
    setFilters(f => f.filter(r => r.id !== id))
  }

  const updateRule = (id: string, updates: Partial<FilterRule>) => {
    setFilters(f => f.map(r => (r.id === id ? { ...r, ...updates } : r)))
  }

  const search = useCallback(async () => {
    const validFilters = filters.filter(f => f.value.trim())
    if (!validFilters.length) {
      setError('Add at least one filter with a value')
      return
    }

    setLoading(true)
    setError(null)
    setDuplicateResult(null)

    try {
      const res = await fetch('/api/shopify/search-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: validFilters }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Search failed')
      setProducts(data.products)
      setSelected(new Set())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setLoading(false)
    }
  }, [filters])

  const toggleSelect = (id: string) => {
    setSelected(s => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    if (selected.size === products.length) {
      setSelected(new Set())
    } else {
      setSelected(new Set(products.map(p => p.gid)))
    }
  }

  const duplicateSelected = async () => {
    if (!selected.size) return

    const confirmed = window.confirm(
      `This will duplicate ${selected.size} product(s) as DRAFT in Shopify.\n\nProceed?`
    )
    if (!confirmed) return

    setDuplicating(true)
    setError(null)
    setDuplicateResult(null)

    try {
      const res = await fetch('/api/shopify/duplicate-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productIds: Array.from(selected) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Duplicate failed')
      setDuplicateResult({ success: data.success, failed: data.failed })
      if (data.success > 0) {
        setSelected(new Set())
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Duplicate failed')
    } finally {
      setDuplicating(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card icon="🔍" title="Multi-Filter" subtitle="Search products by tag, title, status, vendor">
        <div className="space-y-4">
          <div className="space-y-3">
            {filters.map((rule) => (
              <div key={rule.id} className="flex items-center gap-2 flex-wrap">
                <select
                  value={rule.field}
                  onChange={e => updateRule(rule.id, { field: e.target.value as FilterField })}
                  className="px-3 py-2 rounded-lg border text-sm min-w-[140px]"
                  style={{
                    background: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  {FIELDS.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>

                <select
                  value={rule.operator}
                  onChange={e => updateRule(rule.id, { operator: e.target.value as FilterOperator })}
                  className="px-3 py-2 rounded-lg border text-sm min-w-[150px]"
                  style={{
                    background: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                >
                  {OPERATORS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>

                <input
                  type="text"
                  value={rule.value}
                  onChange={e => updateRule(rule.id, { value: e.target.value })}
                  placeholder="Keywords separated by space (e.g. sale 14/03/26)"
                  className="flex-1 min-w-[280px] px-3 py-2 rounded-lg border text-sm"
                  style={{
                    background: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--text)',
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') search()
                  }}
                />

                {filters.length > 1 && (
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="p-2 rounded-lg hover:opacity-80 transition"
                    style={{ color: 'var(--error)' }}
                    title="Remove rule"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={addRule}
              className="text-sm font-medium"
              style={{ color: 'var(--accent)' }}
            >
              + Add Rule
            </button>

            <button
              onClick={search}
              disabled={loading}
              className="px-4 py-2 rounded-lg text-sm font-semibold transition"
              style={{
                background: 'var(--accent)',
                color: '#fff',
                opacity: loading ? 0.6 : 1,
              }}
            >
              {loading ? 'Searching...' : 'Search Products'}
            </button>
          </div>
        </div>
      </Card>

      {error && (
        <div
          className="px-4 py-3 rounded-lg text-sm"
          style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}
        >
          {error}
        </div>
      )}

      {duplicateResult && (
        <div
          className="px-4 py-3 rounded-lg text-sm"
          style={{ background: 'rgba(34,197,94,0.1)', color: 'var(--success)' }}
        >
          Duplicated {duplicateResult.success} product(s) as draft.
          {duplicateResult.failed > 0 && ` ${duplicateResult.failed} failed.`}
        </div>
      )}

      {products.length > 0 && (
        <Card icon="📦" title="Results" subtitle={`${products.length} product(s) found`}>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selected.size === products.length && products.length > 0}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded"
                />
                <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>
                  {products.length} product(s) found
                  {selected.size > 0 && ` · ${selected.size} selected`}
                </span>
              </div>

              <button
                onClick={duplicateSelected}
                disabled={!selected.size || duplicating}
                className="px-4 py-2 rounded-lg text-sm font-semibold transition"
                style={{
                  background: selected.size ? 'var(--accent)' : 'var(--border)',
                  color: selected.size ? '#fff' : 'var(--text3)',
                  opacity: duplicating ? 0.6 : 1,
                }}
              >
                {duplicating ? 'Duplicating...' : `Duplicate ${selected.size || ''} as Draft`}
              </button>
            </div>

            <div className="grid gap-3">
              {products.map(p => (
                <div
                  key={p.gid}
                  onClick={() => toggleSelect(p.gid)}
                  className="flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition hover:border-[var(--accent)]"
                  style={{
                    borderColor: selected.has(p.gid) ? 'var(--accent)' : 'var(--border)',
                    background: selected.has(p.gid) ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(p.gid)}
                    onChange={() => toggleSelect(p.gid)}
                    onClick={e => e.stopPropagation()}
                    className="w-4 h-4 rounded"
                  />

                  {p.image ? (
                    <img
                      src={p.image}
                      alt=""
                      className="w-12 h-12 rounded object-cover"
                      style={{ background: 'var(--border)' }}
                    />
                  ) : (
                    <div
                      className="w-12 h-12 rounded flex items-center justify-center text-xs"
                      style={{ background: 'var(--border)', color: 'var(--text3)' }}
                    >
                      No img
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: 'var(--text)' }}>
                      {p.title}
                    </p>
                    <p className="text-xs truncate" style={{ color: 'var(--text3)' }}>
                      {p.vendor && `${p.vendor} · `}
                      {p.productType && `${p.productType} · `}
                      {p.variantCount} variant(s)
                    </p>
                  </div>

                  <span
                    className="text-xs px-2 py-0.5 rounded-full font-medium uppercase"
                    style={{
                      background: p.status === 'ACTIVE' ? 'rgba(34,197,94,0.15)' : 'rgba(156,163,175,0.15)',
                      color: p.status === 'ACTIVE' ? 'var(--success)' : 'var(--text3)',
                    }}
                  >
                    {p.status}
                  </span>

                  {p.tags.length > 0 && (
                    <div className="hidden sm:flex gap-1 flex-wrap max-w-[200px]">
                      {p.tags.slice(0, 3).map(t => (
                        <span
                          key={t}
                          className="text-xs px-2 py-0.5 rounded-full"
                          style={{ background: 'var(--border)', color: 'var(--text2)' }}
                        >
                          {t}
                        </span>
                      ))}
                      {p.tags.length > 3 && (
                        <span className="text-xs" style={{ color: 'var(--text3)' }}>
                          +{p.tags.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
