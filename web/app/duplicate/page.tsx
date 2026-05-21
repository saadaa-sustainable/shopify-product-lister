'use client'

import { useState, useCallback, useEffect } from 'react'
import Card from '@/components/ui/Card'
import HelpTips from '@/components/ui/HelpTips'
import { motion, AnimatePresence } from 'framer-motion'

const DUPLICATE_TIPS = [
  { icon: '🔍', text: 'Use filters to search products by tag, title, status, vendor, or product type.' },
  { icon: '✓', text: 'Select products to duplicate, then configure transformation settings.' },
  { icon: '📝', text: 'Add suffixes to title, product type, tags, or URL to differentiate copies.' },
  { icon: '💰', text: 'Set a new price for all duplicated products (optional).' },
  { icon: '📊', text: 'Duplicates are logged to Google Sheets for tracking.' },
  { icon: '✅', text: 'All duplicated products are created as DRAFT status.' },
]

const DUPE_PHASE_LABELS = ['', 'Fetch source', 'Duplicating', 'Update metadata', 'Update prices']
const DUPE_TOTAL_PHASES = 4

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
  const [showConfirm, setShowConfirm] = useState(false)

  // Progress state
  const [doneProducts, setDoneProducts] = useState(0)
  const [duplicatingTotal, setDuplicatingTotal] = useState(0)
  const [currentProductName, setCurrentProductName] = useState('')
  const [currentPhase, setCurrentPhase] = useState(0)
  const [phaseMessage, setPhaseMessage] = useState('')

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

  const pct = duplicatingTotal
    ? Math.min(100, Math.round(((doneProducts * DUPE_TOTAL_PHASES + currentPhase) / (duplicatingTotal * DUPE_TOTAL_PHASES)) * 100))
    : 0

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

  const openConfirm = () => {
    if (!selected.size) return
    if (!transform.sheetTabName.trim()) {
      setError('Sheet tab name is required')
      return
    }
    setError(null)
    setShowConfirm(true)
  }

  const runDuplicate = async () => {
    setShowConfirm(false)
    setDuplicating(true)
    setDoneProducts(0)
    setCurrentPhase(0)
    setPhaseMessage('')
    setCurrentProductName('')
    setError(null)
    setDuplicateResult(null)

    const total = selected.size
    setDuplicatingTotal(total)

    const selectedProducts = products.filter(p => selected.has(p.gid))
    const firstPrice = selectedProducts[0]?.price || '?'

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

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Duplicate failed')
      }

      const reader = res.body?.getReader()
      const decoder = new TextDecoder()
      let buf = ''

      while (reader) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const parts = buf.split('\n\n')
        buf = parts.pop() ?? ''

        for (const part of parts) {
          const lines = part.split('\n')
          const eventLine = lines.find(l => l.startsWith('event:'))
          const dataLine = lines.find(l => l.startsWith('data:'))
          if (!dataLine) continue
          const data = JSON.parse(dataLine.slice(5))

          if (eventLine?.includes('progress')) {
            setCurrentProductName(data.productName)
            setCurrentPhase(data.phase)
            setPhaseMessage(data.message)
            if (data.phase === 1) setDoneProducts(data.current - 1)
          } else if (eventLine?.includes('done')) {
            setDuplicateResult({
              success: data.success,
              failed: data.failed,
              sheetTab: data.sheetTab,
              errors: data.errors,
            })
            setCurrentPhase(DUPE_TOTAL_PHASES)
            setDoneProducts(total)
            if (data.success > 0) {
              setSelected(new Set())
              setShowTransform(false)
            }
          } else if (eventLine?.includes('error')) {
            throw new Error(data.error)
          }
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Duplicate failed')
    } finally {
      setDuplicating(false)
    }
  }

  const selectedProducts = products.filter(p => selected.has(p.gid))

  return (
    <div className="space-y-4 sm:space-y-6 overflow-x-hidden">
      <Card icon="🔍" title="Multi-Filter" subtitle="Search by tag, title, status">
        <div className="mb-3 sm:mb-4">
          <HelpTips tips={DUPLICATE_TIPS} label="How does this work?" />
        </div>
        <div className="space-y-3 sm:space-y-4">
          <div className="space-y-2 sm:space-y-3">
            {filters.map((rule) => (
              <div key={rule.id} className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
                <div className="flex gap-1.5 sm:gap-2">
                  <select
                    value={rule.field}
                    onChange={e => updateRule(rule.id, { field: e.target.value as FilterField })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {FIELDS.map(f => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>

                  <select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as FilterOperator })}
                    className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                    style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                  >
                    {OPERATORS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>

                  {filters.length > 1 && (
                    <button
                      onClick={() => removeRule(rule.id)}
                      className="sm:hidden p-2 rounded-lg hover:opacity-80 transition"
                      style={{ color: 'var(--error)', background: 'rgba(239,68,68,0.1)' }}
                      title="Remove rule"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5 sm:gap-2 flex-1">
                  <input
                    type="text"
                    value={rule.value}
                    onChange={e => updateRule(rule.id, { value: e.target.value })}
                    placeholder="Keywords..."
                    className="flex-1 px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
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

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3">
            <button
              onClick={addRule}
              className="text-xs sm:text-sm font-medium text-center sm:text-left"
              style={{ color: 'var(--accent)' }}
            >
              + Add Rule
            </button>

            <button
              onClick={search}
              disabled={loading}
              className="w-full sm:w-auto px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition"
              style={{ background: 'var(--accent)', color: '#fff', opacity: loading ? 0.6 : 1 }}
            >
              {loading ? 'Searching...' : 'Search'}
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
                className="p-3 sm:p-4 rounded-lg sm:rounded-xl border space-y-3 sm:space-y-4"
                style={{ background: 'var(--bg)', borderColor: 'var(--border)' }}
              >
                <div>
                  <h3 className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--text)' }}>
                    Transform Settings
                  </h3>
                  <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text3)' }}>
                    Applies to DUPLICATE only
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:gap-4">
                  <div>
                    <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text2)' }}>
                      Type Suffix
                    </label>
                    <input
                      type="text"
                      value={transform.productTypeSuffix}
                      onChange={e => setTransform(t => ({ ...t, productTypeSuffix: e.target.value }))}
                      placeholder="price test"
                      className="w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text2)' }}>
                      Add Tag
                    </label>
                    <input
                      type="text"
                      value={transform.tagSuffix}
                      onChange={e => setTransform(t => ({ ...t, tagSuffix: e.target.value }))}
                      placeholder="price-test"
                      className="w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text2)' }}>
                      URL Suffix
                    </label>
                    <input
                      type="text"
                      value={transform.urlSuffix}
                      onChange={e => setTransform(t => ({ ...t, urlSuffix: e.target.value }))}
                      placeholder="-2"
                      className="w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text2)' }}>
                      New Price
                    </label>
                    <input
                      type="text"
                      value={transform.newPrice}
                      onChange={e => setTransform(t => ({ ...t, newPrice: e.target.value }))}
                      placeholder="999"
                      className="w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text2)' }}>
                      Sheet Tab Name *
                    </label>
                    <input
                      type="text"
                      value={transform.sheetTabName}
                      onChange={e => setTransform(t => ({ ...t, sheetTabName: e.target.value }))}
                      placeholder="e.g. SDRST"
                      className="w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-xs sm:text-sm"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1 sm:pt-2">
                  <button
                    onClick={openConfirm}
                    disabled={duplicating || !transform.sheetTabName.trim()}
                    className="w-full sm:w-auto px-4 sm:px-6 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition"
                    style={{
                      background: transform.sheetTabName.trim() ? 'var(--accent)' : 'var(--border)',
                      color: transform.sheetTabName.trim() ? '#fff' : 'var(--text3)',
                      opacity: duplicating ? 0.6 : 1,
                    }}
                  >
                    {duplicating ? 'Duplicating…' : `Duplicate ${selected.size}`}
                  </button>
                </div>

                {/* Live progress */}
                <AnimatePresence>
                  {duplicating && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="rounded-xl border p-4 space-y-3"
                      style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-primary)' }}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {currentProductName || 'Starting…'}
                          </p>
                          <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                            {phaseMessage || 'Preparing…'} &nbsp;·&nbsp; Product {doneProducts + 1} of {duplicatingTotal}
                          </p>
                        </div>
                        <p className="text-lg font-bold tabular-nums" style={{ color: 'var(--accent-yellow)' }}>{pct}%</p>
                      </div>

                      <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-mid)' }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.3 }}
                          className="h-full rounded-full"
                          style={{ background: 'linear-gradient(90deg, var(--accent-yellow), var(--accent-sand))' }}
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        {DUPE_PHASE_LABELS.slice(1).map((label, i) => {
                          const phaseN = i + 1
                          const active = phaseN === currentPhase
                          const done = phaseN < currentPhase
                          return (
                            <div key={phaseN} className="flex items-center gap-1.5 flex-1 min-w-0">
                              <motion.div
                                animate={{ scale: active ? 1.2 : 1 }}
                                className="w-2 h-2 rounded-full flex-shrink-0 transition-colors duration-300"
                                style={{
                                  background: active ? 'var(--accent-yellow)' : done ? 'var(--success-alt)' : 'var(--border-mid)',
                                  boxShadow: active ? '0 0 6px rgba(240, 198, 30, 0.6)' : 'none',
                                }}
                              />
                              <span className="text-xs truncate" style={{ color: active ? 'var(--text-secondary)' : 'var(--text-tertiary)' }}>
                                {label}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
              {products.map(p => (
                <div
                  key={p.gid}
                  onClick={() => toggleSelect(p.gid)}
                  className="flex flex-col p-2 sm:p-3 rounded-lg border cursor-pointer transition hover:border-[var(--accent)]"
                  style={{
                    borderColor: selected.has(p.gid) ? 'var(--accent)' : 'var(--border)',
                    background: selected.has(p.gid) ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <div className="flex items-start gap-2 mb-2">
                    <input
                      type="checkbox"
                      checked={selected.has(p.gid)}
                      onChange={() => toggleSelect(p.gid)}
                      onClick={e => e.stopPropagation()}
                      className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded mt-0.5"
                    />
                    {p.image ? (
                      <img
                        src={p.image}
                        alt=""
                        className="w-10 h-10 sm:w-12 sm:h-12 rounded object-cover flex-shrink-0"
                        style={{ background: 'var(--border)' }}
                      />
                    ) : (
                      <div
                        className="w-10 h-10 sm:w-12 sm:h-12 rounded flex items-center justify-center text-[10px] flex-shrink-0"
                        style={{ background: 'var(--border)', color: 'var(--text3)' }}
                      >
                        No img
                      </div>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm font-medium line-clamp-2 mb-1" style={{ color: 'var(--text)' }}>
                    {p.title}
                  </p>
                  <p className="text-[10px] sm:text-xs truncate mb-1" style={{ color: 'var(--text3)' }}>
                    {p.vendor || p.productType || `${p.variantCount}v`}
                  </p>

                  <div className="flex items-center justify-between mt-auto pt-1">
                    <span
                      className="text-[10px] sm:text-xs px-1.5 py-0.5 rounded font-medium"
                      style={{
                        background: p.status === 'ACTIVE' ? 'rgba(34,197,94,0.15)' : 'rgba(156,163,175,0.15)',
                        color: p.status === 'ACTIVE' ? 'var(--success)' : 'var(--text3)',
                      }}
                    >
                      {p.status === 'ACTIVE' ? '●' : '○'}
                    </span>
                    {p.price && (
                      <span className="text-[10px] sm:text-xs font-medium" style={{ color: 'var(--text2)' }}>
                        ₹{p.price}
                      </span>
                    )}
                  </div>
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
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
            {batches.map((b, i) => (
              <div
                key={i}
                onClick={() => openBatchModal(b)}
                className="p-2 sm:p-3 rounded-lg border cursor-pointer transition hover:shadow-md"
                style={{
                  borderColor: 'var(--border)',
                  background: 'var(--bg)',
                }}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="text-sm sm:text-base">📄</span>
                  <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                    {b.tabName}
                  </p>
                </div>
                <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text3)' }}>
                  {b.count} products
                </p>
                <p className="text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--accent)' }}>
                  ₹{b.originalPrice} → ₹{b.newPrice}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Confirm overview modal */}
      <AnimatePresence>
        {showConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setShowConfirm(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg rounded-2xl p-5 space-y-4"
              style={{ background: 'var(--surface)' }}
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" fill="none" stroke="var(--warning-mid)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 flex-shrink-0">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
                <p className="font-bold text-base" style={{ color: 'var(--text)' }}>Confirm Duplicate</p>
              </div>

              <p className="text-sm" style={{ color: 'var(--text2)' }}>
                This will create{' '}
                <strong style={{ color: 'var(--text)' }}>{selected.size} product(s)</strong>{' '}
                as <strong style={{ color: 'var(--text)' }}>DRAFT</strong> in Shopify.
              </p>

              <div className="p-3 rounded-xl text-xs space-y-1.5" style={{ background: 'var(--bg)' }}>
                <div className="flex gap-2">
                  <span style={{ color: 'var(--text3)' }}>Type suffix:</span>
                  <span style={{ color: 'var(--text)' }}>{transform.productTypeSuffix || '(none)'}</span>
                </div>
                <div className="flex gap-2">
                  <span style={{ color: 'var(--text3)' }}>Add tag:</span>
                  <span style={{ color: 'var(--text)' }}>{transform.tagSuffix || '(none)'}</span>
                </div>
                <div className="flex gap-2">
                  <span style={{ color: 'var(--text3)' }}>URL suffix:</span>
                  <span style={{ color: 'var(--text)' }}>{transform.urlSuffix}</span>
                </div>
                <div className="flex gap-2">
                  <span style={{ color: 'var(--text3)' }}>New price:</span>
                  <span style={{ color: 'var(--text)' }}>{transform.newPrice ? `₹${transform.newPrice}` : '(keep original)'}</span>
                </div>
                <div className="flex gap-2">
                  <span style={{ color: 'var(--text3)' }}>Compare-at:</span>
                  <span style={{ color: 'var(--text)' }}>base price × 2</span>
                </div>
                {transform.tagSuffix && (
                  <div className="flex gap-2">
                    <span style={{ color: 'var(--text3)' }}>product_variants:</span>
                    <span style={{ color: 'var(--text)' }}>all products tagged &quot;{transform.tagSuffix}&quot;</span>
                  </div>
                )}
                <div className="flex gap-2">
                  <span style={{ color: 'var(--text3)' }}>Sheet tab:</span>
                  <span style={{ color: 'var(--accent)' }}>{transform.sheetTabName}</span>
                </div>
              </div>

              <div className="space-y-1">
                {selectedProducts.slice(0, 3).map((p, i) => (
                  <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text2)' }}>
                    <span style={{ color: 'var(--text3)' }}>·</span>
                    <span className="flex-1 truncate">{p.title}</span>
                    {p.price && <span style={{ color: 'var(--text3)' }}>₹{p.price}</span>}
                  </p>
                ))}
                {selected.size > 3 && (
                  <p className="text-xs" style={{ color: 'var(--text3)' }}>… and {selected.size - 3} more</p>
                )}
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowConfirm(false)}
                  className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold border transition hover:opacity-80"
                  style={{ borderColor: 'var(--border)', color: 'var(--text2)', background: 'transparent' }}
                >
                  Cancel
                </button>
                <motion.button
                  onClick={runDuplicate}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold transition"
                  style={{ background: 'var(--accent)', color: '#fff' }}
                >
                  Yes, duplicate now
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
