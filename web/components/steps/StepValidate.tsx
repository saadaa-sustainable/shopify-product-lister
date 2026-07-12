'use client'

import React, { useState } from 'react'
import { useWizard } from '@/context/wizard'
import type { ValidationResult } from '@/context/wizard'
import Card from '@/components/ui/Card'
import { Button, Input, StatusPill, EmptyState } from '@/components/ui'
import { motion, AnimatePresence } from 'framer-motion'
import { FileSpreadsheet, Search, Inbox, Pencil } from 'lucide-react'

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]

export default function StepValidate() {
  const { state, dispatch } = useWizard()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [collapsedRows, setCollapsedRows] = useState<Set<number>>(new Set())
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; size: string } | null>(null)
  const [editValue, setEditValue] = useState('')

  async function runValidation() {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/shopify/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: state.rows }),
      })
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? `HTTP ${res.status}`) }
      const { results, generatedSkus }: { results: ValidationResult[]; generatedSkus: Record<number, Record<string, string>> } = await res.json()
      dispatch({ type: 'SET_VALIDATION', results })
      dispatch({ type: 'SET_GENERATED_SKUS', skus: generatedSkus })
      setCollapsedRows(new Set())
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setLoading(false) }
  }

  function toggleRow(rowIdx: number) {
    setCollapsedRows(prev => {
      const next = new Set(prev)
      next.has(rowIdx) ? next.delete(rowIdx) : next.add(rowIdx)
      return next
    })
  }

  function startEdit(rowIdx: number, size: string, current: string) {
    setEditingCell({ rowIdx, size })
    setEditValue(current)
  }

  function commitEdit() {
    if (!editingCell) return
    dispatch({ type: 'EDIT_SKU', rowIdx: editingCell.rowIdx, size: editingCell.size, sku: editValue.trim() })
    setEditingCell(null)
  }

  function cancelEdit() {
    setEditingCell(null)
  }

  const val = state.validation
  const genSkus = state.generatedSkus
  const okCount  = val?.filter(r => r.issues.length === 0).length ?? 0
  const errCount = val ? val.length - okCount : 0

  return (
    <Card icon={<Search className="w-5 h-5" aria-hidden="true" />} title="Validate products" subtitle="Read-only checks against your live Shopify store. No products are changed.">

      <div className="mb-4 flex items-center gap-3 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-muted)] px-3 py-2.5">
        <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text-primary)]">{state.filename}</p>
        <span className="shrink-0 text-xs font-mono tabular-nums text-[var(--text-tertiary)]">{state.rows.length} rows</span>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <Button
          onClick={runValidation}
          loading={loading}
          disabled={loading}
        >
          {loading ? 'Validating…' : (val ? 'Re-run checks' : 'Run pre-flight checks')}
        </Button>
        <Button variant="secondary" onClick={() => dispatch({ type: 'RESET' })} disabled={loading}>
          Choose another file
        </Button>
      </div>

      {loading && (
        <div className="w-full h-1.5 rounded-full overflow-hidden mb-6" style={{ background: 'var(--bg-muted)' }} role="progressbar" aria-label="Validating products">
          <div className="h-full w-full shimmer" />
        </div>
      )}

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            role="alert"
            className="mb-6 flex items-start gap-2.5 text-sm rounded-xl px-4 py-3"
            style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {val && val.length === 0 && (
        <EmptyState
          icon={<Inbox className="w-8 h-8" aria-hidden="true" />}
          title="No products to validate"
          hint="Upload a spreadsheet with product rows in Step 1."
        />
      )}

      {val && val.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
        >
          {errCount === 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="flex items-center gap-2.5 px-4 py-3 rounded-xl border mb-6 text-sm"
              style={{ background: 'var(--success-bg)', borderColor: 'color-mix(in srgb, var(--success-mid) 35%, transparent)', color: 'var(--success-text)' }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 flex-shrink-0" aria-hidden="true">
                <path d="M20 6L9 17l-5-5" />
              </svg>
              All {val.length} product{val.length !== 1 ? 's' : ''} passed. Ready to publish.
            </motion.div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-6">
            {[
              { label: 'Valid',  value: okCount,    color: 'var(--success-text)', bg: 'var(--success-bg)', border: 'color-mix(in srgb, var(--success-mid) 25%, transparent)' },
              { label: 'Issues', value: errCount,   color: 'var(--error-text)', bg: 'var(--error-bg)', border: 'color-mix(in srgb, var(--error-mid) 25%, transparent)' },
              { label: 'Total',  value: val.length, color: 'var(--text-primary)', bg: 'var(--bg-muted)', border: 'var(--border-primary)' },
            ].map(({ label, value, color, bg, border }, idx) => (
              <motion.div
                key={label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.2, ease: EASE_OUT }}
                className="rounded-xl p-3 text-center border"
                style={{ background: bg, borderColor: border }}
              >
                <div className="text-2xl font-bold tabular-nums font-mono" style={{ color }}>{value}</div>
                <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--text-tertiary)' }}>{label}</div>
              </motion.div>
            ))}
          </div>

          {/* Mobile card list */}
          <div className="space-y-2 md:hidden">
            {val.map((r, i) => {
              const skus = genSkus[i]
              const collapsed = collapsedRows.has(i)
              return (
                <motion.div
                  key={r.row}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.03, 0.3), duration: 0.15, ease: EASE_OUT }}
                  className="rounded-xl border px-4 py-3"
                  style={{
                    borderColor: r.issues.length
                      ? 'color-mix(in srgb, var(--error-mid) 35%, transparent)'
                      : 'color-mix(in srgb, var(--success-mid) 35%, transparent)',
                    background:  r.issues.length ? 'var(--error-bg)' : 'var(--success-bg)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{r.product}</p>
                      <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>Row {r.row}</p>
                    </div>
                    {r.issues.length
                      ? <StatusPill status="error" label={`${r.issues.length} issue${r.issues.length > 1 ? 's' : ''}`} />
                      : <StatusPill status="success" label="OK" />}
                  </div>
                  {r.issues.map((issue, j) => (
                    <p key={j} className="text-xs mt-1.5 flex items-start gap-1" style={{ color: 'var(--error-text)' }}>
                      <span className="flex-shrink-0" aria-hidden="true">-</span> {issue}
                    </p>
                  ))}
                  {skus && (
                    <>
                      <button
                        onClick={() => toggleRow(i)}
                        className="mt-2 text-xs flex items-center gap-1"
                        style={{ color: 'var(--text-tertiary)' }}
                        aria-expanded={!collapsed}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                          className={`w-3 h-3 transition-transform ${collapsed ? '' : 'rotate-90'}`} aria-hidden="true">
                          <path d="M9 18l6-6-6-6" />
                        </svg>
                        {collapsed ? 'Show' : 'Hide'} SKUs ({Object.keys(skus).length})
                      </button>
                      <AnimatePresence>
                        {!collapsed && (
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15, ease: EASE_OUT }}
                            className="mt-2 rounded-lg overflow-hidden border"
                            style={{ borderColor: 'var(--border-primary)' }}
                          >
                            <table className="w-full text-xs">
                              <thead>
                                <tr style={{ background: 'var(--bg-muted)' }}>
                                  <th className="px-3 py-1.5 text-left font-semibold" style={{ color: 'var(--text-tertiary)' }}>Size</th>
                                  <th className="px-3 py-1.5 text-left font-semibold font-mono" style={{ color: 'var(--text-tertiary)' }}>SKU</th>
                                  <th className="px-3 py-1.5" />
                                </tr>
                              </thead>
                              <tbody>
                                {Object.entries(skus).map(([size, sku]) => {
                                  const isEditing = editingCell?.rowIdx === i && editingCell?.size === size
                                  return (
                                    <tr key={size} className="border-t" style={{ borderColor: 'var(--border-soft)' }}>
                                      <td className="px-3 py-1.5" style={{ color: 'var(--text-secondary)' }}>{size}</td>
                                      <td className="px-3 py-1.5 font-mono" style={{ color: 'var(--text-primary)' }}>
                                        {isEditing ? (
                                          <Input
                                            autoFocus
                                            aria-label={`SKU for size ${size}`}
                                            className="w-full py-0.5 text-xs font-mono"
                                            value={editValue}
                                            onChange={e => setEditValue(e.target.value)}
                                            onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') cancelEdit() }}
                                            onBlur={commitEdit}
                                          />
                                        ) : sku}
                                      </td>
                                      <td className="px-3 py-1.5 text-right">
                                        {!isEditing && (
                                          <button onClick={() => startEdit(i, size, sku)} className="text-xs" style={{ color: 'var(--text-tertiary)' }} title="Edit SKU" aria-label={`Edit SKU for size ${size}`}><Pencil className="w-3.5 h-3.5" aria-hidden="true" /></button>
                                        )}
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </>
                  )}
                </motion.div>
              )
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: 'var(--bg-muted)' }}>
                  {['Row', 'Product', 'Status', 'Issues', 'SKUs'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-xs uppercase tracking-wide" style={{ color: 'var(--text-tertiary)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {val.map((r, i) => {
                  const skus = genSkus[i]
                  const collapsed = collapsedRows.has(i)
                  return (
                    <React.Fragment key={r.row}>
                      <tr className="border-t transition-colors hover:bg-[var(--bg-muted)]" style={{ borderColor: 'var(--border-soft)' }}>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text-tertiary)' }}>{r.row}</td>
                        <td className="px-4 py-3 font-medium" style={{ color: 'var(--text-primary)' }}>{r.product}</td>
                        <td className="px-4 py-3">
                          {r.issues.length
                            ? <StatusPill status="error" label="Issues" />
                            : <StatusPill status="success" label="OK" />}
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {r.issues.join(', ') || <span style={{ color: 'var(--text-tertiary)' }}>-</span>}
                        </td>
                        <td className="px-4 py-3">
                          {skus ? (
                            <button
                              onClick={() => toggleRow(i)}
                              className="btn-ghost text-xs flex items-center gap-1 px-2.5 py-1"
                              aria-expanded={!collapsed}
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                                className={`w-3 h-3 transition-transform ${collapsed ? '' : 'rotate-90'}`} aria-hidden="true">
                                <path d="M9 18l6-6-6-6" />
                              </svg>
                              {collapsed ? 'Show' : 'Hide'} {Object.keys(skus).length} SKUs
                            </button>
                          ) : (
                            <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>-</span>
                          )}
                        </td>
                      </tr>
                      <AnimatePresence>
                        {skus && !collapsed && (
                          <motion.tr
                            key={`${r.row}-skus`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15, ease: EASE_OUT }}
                            className="border-t"
                            style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-muted)' }}
                          >
                            <td colSpan={5} className="px-6 py-3">
                              <div className="flex flex-wrap gap-2">
                                {Object.entries(skus).map(([size, sku]) => {
                                  const isEditing = editingCell?.rowIdx === i && editingCell?.size === size
                                  return (
                                    <span key={size} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono"
                                      style={{ borderColor: 'var(--border-mid)', background: 'var(--bg-white)', color: 'var(--text-secondary)' }}>
                                      <span style={{ color: 'var(--text-tertiary)' }}>{size}</span>
                                      <span aria-hidden="true">-</span>
                                      {isEditing ? (
                                        <Input
                                          autoFocus
                                          aria-label={`SKU for size ${size}`}
                                          className="rounded px-1 py-0 text-xs font-mono w-28"
                                          value={editValue}
                                          onChange={e => setEditValue(e.target.value)}
                                          onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') cancelEdit() }}
                                          onBlur={commitEdit}
                                        />
                                      ) : (
                                        <>
                                          <span style={{ color: 'var(--text-primary)' }}>{sku}</span>
                                          <button
                                            onClick={() => startEdit(i, size, sku)}
                                            className="text-xs leading-none"
                                            style={{ color: 'var(--text-tertiary)' }}
                                            title="Edit SKU"
                                            aria-label={`Edit SKU for size ${size}`}
                                          ><Pencil className="w-3.5 h-3.5" aria-hidden="true" /></button>
                                        </>
                                      )}
                                    </span>
                                  )
                                })}
                              </div>
                            </td>
                          </motion.tr>
                        )}
                      </AnimatePresence>
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}
    </Card>
  )
}
