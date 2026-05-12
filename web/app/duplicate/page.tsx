'use client'

import { useState, useCallback, useEffect } from 'react'
import Card from '@/components/ui/Card'
import HelpTips from '@/components/ui/HelpTips'

const DUPLICATE_TIPS = [
  { icon: '🔍', text: 'Use filters to search products by tag, title, status, vendor, or product type.' },
  { icon: '✓', text: 'Select products to duplicate, then configure transformation settings.' },
  { icon: '📝', text: 'Add suffixes to title, product type, tags, or URL to differentiate copies.' },
  { icon: '💰', text: 'Set a new price for all duplicated products (optional).' },
  { icon: '📊', text: 'Duplicates are logged to Google Sheets for tracking.' },
  { icon: '✅', text: 'All duplicated products are created as DRAFT status.' },
]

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
  handle: string
  price: string
}

interface TransformSettings {
  titleSuffix: string
  productTypeSuffix: string
  tagSuffix: string
  urlSuffix: string
  newPrice: string
  sheetTabName: string
}

interface DuplicateBatch {
  tabName: string
  timestamp: string
  count: number
  originalPrice: string
  newPrice: string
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
  const [duplicateResult, setDuplicateResult] = useState<{ success: number; failed: number; sheetTab?: string; errors?: string[] } | null>(null)

  const [transform, setTransform] = useState<TransformSettings>({
    titleSuffix: '',
    productTypeSuffix: ' price test',
    tagSuffix: '',
    urlSuffix: '-2',
    newPrice: '',
    sheetTabName: '',
  })

  const [showTransform, setShowTransform] = useState(false)
  const [batches, setBatches] = useState<DuplicateBatch[]>([])
  const [loadingBatches, setLoadingBatches] = useState(true)

  const [selectedBatch, setSelectedBatch] = useState<DuplicateBatch | null>(null)
  const [batchContent, setBatchContent] = useState<{ header: string[]; rows: string[][] } | null>(null)
  const [loadingBatchContent, setLoadingBatchContent] = useState(false)

  useEffect(() => {
    fetch('/api/shopify/duplicate-batches')
      .then(r => r.json())
      .then(data => {
        if (data.batches) setBatches(data.batches)
      })
      .catch(() => {})
      .finally(() => setLoadingBatches(false))
  }, [duplicateResult])

  const openBatchModal = async (batch: DuplicateBatch) => {
    setSelectedBatch(batch)
    setBatchContent(null)
    setLoadingBatchContent(true)

    try {
      const res = await fetch(`/api/shopify/duplicate-batch-content?tab=${encodeURIComponent(batch.tabName)}`)
      const data = await res.json()
      if (res.ok) {
        setBatchContent({ header: data.header, rows: data.rows })
      }
    } catch { /* */ }
    finally {
      setLoadingBatchContent(false)
    }
  }

  const closeBatchModal = () => {
    setSelectedBatch(null)
    setBatchContent(null)
  }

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
        body: JSON.stringify({ filters: validFilters, includePrice: true }),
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

    if (!transform.sheetTabName.trim()) {
      setError('Sheet tab name is required')
      return
    }

    const selectedProducts = products.filter(p => selected.has(p.gid))
    const firstPrice = selectedProducts[0]?.price || '?'

    const confirmed = window.confirm(
      `This will duplicate ${selected.size} product(s) as DRAFT in Shopify with transformations:\n\n` +
      `• Product Type suffix: "${transform.productTypeSuffix || '(none)'}"\n` +
      `• Add Tag: "${transform.tagSuffix || '(none)'}"\n` +
      `• URL suffix: "${transform.urlSuffix}"\n` +
      `• New Price: ${transform.newPrice || '(keep original)'}\n` +
      `• Sheet Tab: "${transform.sheetTabName}"\n\n` +
      `Title remains same as original (no "Copy" suffix).\n\n` +
      `Proceed?`
    )
    if (!confirmed) return

    setDuplicating(true)
    setError(null)
    setDuplicateResult(null)

    try {
      const res = await fetch('/api/shopify/duplicate-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productIds: Array.from(selected),
          transform: {
            titleSuffix: transform.titleSuffix,
            productTypeSuffix: transform.productTypeSuffix,
            tagSuffix: transform.tagSuffix,
            urlSuffix: transform.urlSuffix,
            newPrice: transform.newPrice,
          },
          sheetTabName: transform.sheetTabName,
          originalPrice: firstPrice,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Duplicate failed')
      setDuplicateResult({
        success: data.success,
        failed: data.failed,
        sheetTab: data.sheetTab,
        errors: data.errors,
      })
      if (data.success > 0) {
        setSelected(new Set())
        setShowTransform(false)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Duplicate failed')
    } finally {
      setDuplicating(false)
    }
  }

  return (
    <div className="space-y-6 overflow-x-hidden">
      <Card icon="🔍" title="Multi-Filter" subtitle="Search products by tag, title, status, vendor">
        <div className="mb-4">
          <HelpTips tips={DUPLICATE_TIPS} label="How does this work?" />
        </div>
        <div className="space-y-4">
          <div className="space-y-3">
            {filters.map((rule) => (
              <div key={rule.id} className="flex flex-col sm:flex-row gap-2">
                <div className="flex gap-2">
                  <select
                    value={rule.field}
                    onChange={e => updateRule(rule.id, { field: e.target.value as FilterField })}
                    className="flex-1 sm:flex-none px-3 py-2.5 rounded-lg border text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {FIELDS.map(f => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>

                  <select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as FilterOperator })}
                    className="flex-1 sm:flex-none px-3 py-2.5 rounded-lg border text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {OPERATORS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>

                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="sm:hidden p-2.5 rounded-lg hover:opacity-80 transition"
                      style={{ color: 'var(--error)', background: 'rgba(239,68,68,0.1)' }}
                      title="Remove rule"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex gap-2 flex-1">
                  <input
                    type="text"
                    value={rule.value}
                    onChange={e => updateRule(rule.id, { value: e.target.value })}
                    placeholder="Keywords (e.g. sale 14/03/26)"
                    className="flex-1 px-3 py-2.5 rounded-lg border text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    onKeyDown={e => { if (e.key === 'Enter') search() }}
                  />

                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="hidden sm:flex p-2.5 rounded-lg hover:opacity-80 transition items-center justify-center"
                      style={{ color: 'var(--error)' }}
                      title="Remove rule"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-3">
            <button
              onClick={addRule}
              className="text-sm font-medium text-center sm:text-left"
              style={{ color: 'var(--accent)' }}
            >
              + Add Rule
            </button>

            <button
              onClick={search}
              disabled={loading}
              className="w-full sm:w-auto px-4 py-3 sm:py-2 rounded-lg text-sm font-semibold transition"
              style={{ background: 'var(--accent)', color: '#fff', opacity: loading ? 0.6 : 1 }}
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
        <div className="space-y-2">
          <div
            className="px-4 py-3 rounded-lg text-sm"
            style={{ background: 'rgba(34,197,94,0.1)', color: 'var(--success)' }}
          >
            Duplicated {duplicateResult.success} product(s) as draft.
            {duplicateResult.failed > 0 && ` ${duplicateResult.failed} failed.`}
            {duplicateResult.sheetTab && ` Logged to sheet tab: ${duplicateResult.sheetTab}`}
          </div>
          {duplicateResult.errors && duplicateResult.errors.length > 0 && (
            <div
              className="px-4 py-3 rounded-lg text-sm space-y-1"
              style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}
            >
              <p className="font-medium">Errors:</p>
              <ul className="list-disc list-inside text-xs">
                {duplicateResult.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {products.length > 0 && (
        <Card icon="📦" title="Results" subtitle={`${products.length} product(s) found`}>
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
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
                onClick={() => setShowTransform(s => !s)}
                disabled={!selected.size}
                className="px-4 py-2 rounded-lg text-sm font-semibold transition"
                style={{
                  background: selected.size ? 'var(--accent)' : 'var(--border)',
                  color: selected.size ? '#fff' : 'var(--text3)',
                }}
              >
                {showTransform ? 'Hide Settings' : `Configure Duplicate (${selected.size})`}
              </button>
            </div>

            {showTransform && selected.size > 0 && (
              <div
                className="p-4 rounded-xl border space-y-4"
                style={{ background: 'var(--bg)', borderColor: 'var(--border)' }}
              >
                <h3 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                  Transformation Settings
                </h3>
                <p className="text-xs" style={{ color: 'var(--text3)' }}>
                  These changes apply to the DUPLICATE only. Original products remain unchanged.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text2)' }}>
                      Product Type Suffix
                    </label>
                    <input
                      type="text"
                      value={transform.productTypeSuffix}
                      onChange={e => setTransform(t => ({ ...t, productTypeSuffix: e.target.value }))}
                      placeholder="e.g. price test"
                      className="w-full px-3 py-2 rounded-lg border text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text2)' }}>
                      Add Tag (to duplicate)
                    </label>
                    <input
                      type="text"
                      value={transform.tagSuffix}
                      onChange={e => setTransform(t => ({ ...t, tagSuffix: e.target.value }))}
                      placeholder="e.g. price-test (optional)"
                      className="w-full px-3 py-2 rounded-lg border text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>
                      New tag added to duplicate product
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text2)' }}>
                      URL Handle Suffix
                    </label>
                    <input
                      type="text"
                      value={transform.urlSuffix}
                      onChange={e => setTransform(t => ({ ...t, urlSuffix: e.target.value }))}
                      placeholder="e.g. -2"
                      className="w-full px-3 py-2 rounded-lg border text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>
                      "/products/cotton-pant" → "/products/cotton-pant{transform.urlSuffix}"
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text2)' }}>
                      New Base Price (all variants)
                    </label>
                    <input
                      type="text"
                      value={transform.newPrice}
                      onChange={e => setTransform(t => ({ ...t, newPrice: e.target.value }))}
                      placeholder="e.g. 999 (leave empty to keep original)"
                      className="w-full px-3 py-2 rounded-lg border text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text2)' }}>
                      Sheet Tab Name *
                    </label>
                    <input
                      type="text"
                      value={transform.sheetTabName}
                      onChange={e => setTransform(t => ({ ...t, sheetTabName: e.target.value }))}
                      placeholder="e.g. SDRST"
                      className="w-full px-3 py-2 rounded-lg border text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                    <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>
                      Creates new tab in Google Sheet to track original vs duplicate URLs
                    </p>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={duplicateSelected}
                    disabled={duplicating || !transform.sheetTabName.trim()}
                    className="px-6 py-2.5 rounded-lg text-sm font-semibold transition"
                    style={{
                      background: transform.sheetTabName.trim() ? 'var(--accent)' : 'var(--border)',
                      color: transform.sheetTabName.trim() ? '#fff' : 'var(--text3)',
                      opacity: duplicating ? 0.6 : 1,
                    }}
                  >
                    {duplicating ? 'Duplicating...' : `Duplicate ${selected.size} Products as Draft`}
                  </button>
                </div>
              </div>
            )}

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
                      {p.price && ` · ₹${p.price}`}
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

      <Card icon="📋" title="Duplicate Batches" subtitle="Click to view sheet content">
        {loadingBatches ? (
          <p className="text-sm" style={{ color: 'var(--text3)' }}>Loading...</p>
        ) : batches.length === 0 ? (
          <p className="text-sm" style={{ color: 'var(--text3)' }}>No duplicate batches yet</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {batches.map((b, i) => (
              <div
                key={i}
                onClick={() => openBatchModal(b)}
                className="p-4 rounded-xl border cursor-pointer transition hover:shadow-md"
                style={{
                  borderColor: 'var(--border)',
                  background: 'var(--bg)',
                }}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-lg">📄</span>
                  <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                    {b.tabName}
                  </p>
                </div>
                <p className="text-xs" style={{ color: 'var(--text3)' }}>
                  {b.count} products
                </p>
                <p className="text-xs mt-1" style={{ color: 'var(--accent)' }}>
                  ₹{b.originalPrice} → ₹{b.newPrice}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {selectedBatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.5)' }}
          onClick={closeBatchModal}
        >
          <div
            className="w-full max-w-3xl max-h-[80vh] rounded-2xl overflow-hidden flex flex-col"
            style={{ background: 'var(--surface)' }}
            onClick={e => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between px-6 py-4 border-b"
              style={{ borderColor: 'var(--border)' }}
            >
              <div>
                <h2 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
                  {selectedBatch.tabName}
                </h2>
                <p className="text-xs" style={{ color: 'var(--text3)' }}>
                  {selectedBatch.count} products · ₹{selectedBatch.originalPrice} → ₹{selectedBatch.newPrice}
                </p>
              </div>
              <button
                onClick={closeBatchModal}
                className="p-2 rounded-lg hover:opacity-70"
                style={{ color: 'var(--text2)' }}
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-auto p-6">
              {loadingBatchContent ? (
                <p className="text-sm" style={{ color: 'var(--text3)' }}>Loading sheet content...</p>
              ) : batchContent ? (
                <div className="space-y-2">
                  <div
                    className="grid grid-cols-2 gap-2 p-3 rounded-lg text-xs font-semibold"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <span className="truncate">{batchContent.header[0] || 'Original URL'}</span>
                    <span className="truncate">{batchContent.header[1] || 'New URL'}</span>
                  </div>
                  {batchContent.rows.map((row, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-2 gap-2 p-3 rounded-lg border text-xs"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <a
                        href={row[0]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        {row[0]?.replace('https://saadaa.in/products/', '') || '-'}
                      </a>
                      <a
                        href={row[1]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        {row[1]?.replace('https://saadaa.in/products/', '') || '-'}
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm" style={{ color: 'var(--text3)' }}>No content found</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
