'use client'

import React, { useState } from 'react'
import { useWizard } from '@/context/wizard'
import type { ValidationResult } from '@/context/wizard'
import Card from '@/components/ui/Card'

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
    <Card icon="🔍" title="Step 2 · Validate" subtitle="Read-only checks against your live Shopify store — no writes">

      <button
        onClick={runValidation}
        disabled={loading}
        className="btn-base inline-flex items-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold mb-5"
        style={{ background: 'var(--accent)', boxShadow: loading ? 'none' : '0 2px 12px rgba(99,102,241,0.35)' }}
      >
        {loading ? (
          <>
            <svg className="spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
              <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
            </svg>
            Validating…
          </>
        ) : (
          <>{val ? 'Re-run checks' : 'Run pre-flight checks'}</>
        )}
      </button>

      {loading && (
        <div className="w-full h-1.5 rounded-full overflow-hidden mb-5" style={{ background: 'var(--surface2)' }}>
          <div className="progress-shimmer h-full rounded-full" style={{ width: '70%' }} />
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-start gap-2.5 text-sm text-red-400 bg-red-900/15 border border-red-900/30 rounded-xl px-4 py-3">
          <span className="mt-0.5 flex-shrink-0">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {val && (
        <>
          {errCount === 0 && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl border mb-5 text-sm animate-in"
              style={{ background: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.28)', color: '#059669' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 flex-shrink-0">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
              All {val.length} product{val.length !== 1 ? 's' : ''} passed — ready for Step 3.
            </div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            {[
              { label: 'Valid',  value: okCount,    color: '#10b981', bg: 'rgba(16,185,129,0.1)', border: 'rgba(16,185,129,0.2)' },
              { label: 'Issues', value: errCount,   color: '#f87171', bg: 'rgba(248,113,113,0.1)', border: 'rgba(248,113,113,0.2)' },
              { label: 'Total',  value: val.length, color: 'var(--text)', bg: 'var(--surface2)', border: 'var(--border)' },
            ].map(({ label, value, color, bg, border }) => (
              <div key={label} className="rounded-xl p-3 text-center border"
                style={{ background: bg, borderColor: border }}>
                <div className="text-2xl font-bold" style={{ color }}>{value}</div>
                <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--text3)' }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Mobile card list */}
          <div className="space-y-2 md:hidden">
            {val.map((r, i) => {
              const skus = genSkus[i]
              const collapsed = collapsedRows.has(i)
              return (
                <div key={r.row} className="rounded-xl border px-4 py-3 transition-all"
                  style={{
                    borderColor: r.issues.length ? 'rgba(248,113,113,0.3)' : 'rgba(16,185,129,0.3)',
                    background:  r.issues.length ? 'rgba(248,113,113,0.06)' : 'rgba(16,185,129,0.06)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>{r.product}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text3)' }}>Row {r.row}</p>
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0 border ${r.issues.length ? 'text-red-600' : 'text-emerald-600'}`}
                      style={r.issues.length
                        ? { background: 'rgba(220,38,38,0.12)', borderColor: 'rgba(220,38,38,0.25)' }
                        : { background: 'rgba(5,150,105,0.12)', borderColor: 'rgba(5,150,105,0.25)' }}>
                      {r.issues.length ? `${r.issues.length} issue${r.issues.length > 1 ? 's' : ''}` : '✓ OK'}
                    </span>
                  </div>
                  {r.issues.map((issue, j) => (
                    <p key={j} className="text-xs text-red-400 mt-1.5 flex items-start gap-1">
                      <span className="flex-shrink-0">·</span> {issue}
                    </p>
                  ))}
                  {skus && (
                    <>
                      <button
                        onClick={() => toggleRow(i)}
                        className="mt-2 text-xs flex items-center gap-1"
                        style={{ color: 'var(--text3)' }}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                          className={`w-3 h-3 transition-transform ${collapsed ? '' : 'rotate-90'}`}>
                          <path d="M9 18l6-6-6-6"/>
                        </svg>
                        {collapsed ? 'Show' : 'Hide'} SKUs ({Object.keys(skus).length})
                      </button>
                      {!collapsed && (
                        <div className="mt-2 rounded-lg overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
                          <table className="w-full text-xs">
                            <thead>
                              <tr style={{ background: 'var(--surface2)' }}>
                                <th className="px-3 py-1.5 text-left font-semibold" style={{ color: 'var(--text3)' }}>Size</th>
                                <th className="px-3 py-1.5 text-left font-semibold font-mono" style={{ color: 'var(--text3)' }}>SKU</th>
                                <th className="px-3 py-1.5" />
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(skus).map(([size, sku]) => {
                                const isEditing = editingCell?.rowIdx === i && editingCell?.size === size
                                return (
                                  <tr key={size} className="border-t" style={{ borderColor: 'var(--border)' }}>
                                    <td className="px-3 py-1.5" style={{ color: 'var(--text2)' }}>{size}</td>
                                    <td className="px-3 py-1.5 font-mono" style={{ color: 'var(--text)' }}>
                                      {isEditing ? (
                                        <input
                                          autoFocus
                                          className="w-full rounded px-1.5 py-0.5 text-xs font-mono border outline-none"
                                          style={{ borderColor: 'var(--accent)', background: 'var(--surface)', color: 'var(--text)' }}
                                          value={editValue}
                                          onChange={e => setEditValue(e.target.value)}
                                          onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') cancelEdit() }}
                                          onBlur={commitEdit}
                                        />
                                      ) : sku}
                                    </td>
                                    <td className="px-3 py-1.5 text-right">
                                      {!isEditing && (
                                        <button onClick={() => startEdit(i, size, sku)} className="text-xs" style={{ color: 'var(--text3)' }} title="Edit SKU">✏️</button>
                                      )}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {['Row', 'Product', 'Status', 'Issues', 'SKUs'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-xs uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {val.map((r, i) => {
                  const skus = genSkus[i]
                  const collapsed = collapsedRows.has(i)
                  return (
                    <React.Fragment key={r.row}>
                      <tr className="tr-hover border-t"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text3)' }}>{r.row}</td>
                        <td className="px-4 py-3 font-medium" style={{ color: 'var(--text)' }}>{r.product}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${r.issues.length ? 'text-red-600' : 'text-emerald-600'}`}
                            style={r.issues.length
                              ? { background: 'rgba(220,38,38,0.12)', borderColor: 'rgba(220,38,38,0.25)' }
                              : { background: 'rgba(5,150,105,0.12)', borderColor: 'rgba(5,150,105,0.25)' }}>
                            {r.issues.length ? '⚠ Issues' : '✓ OK'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>
                          {r.issues.join(' · ') || <span style={{ color: 'var(--text3)' }}>—</span>}
                        </td>
                        <td className="px-4 py-3">
                          {skus ? (
                            <button
                              onClick={() => toggleRow(i)}
                              className="text-xs flex items-center gap-1 px-2.5 py-1 rounded-lg border transition-all"
                              style={{ borderColor: 'var(--border2)', color: 'var(--text3)', background: 'var(--surface2)' }}
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                                className={`w-3 h-3 transition-transform ${collapsed ? '' : 'rotate-90'}`}>
                                <path d="M9 18l6-6-6-6"/>
                              </svg>
                              {collapsed ? 'Show' : 'Hide'} {Object.keys(skus).length} SKUs
                            </button>
                          ) : (
                            <span className="text-xs" style={{ color: 'var(--text3)' }}>—</span>
                          )}
                        </td>
                      </tr>
                      {skus && !collapsed && (
                        <tr key={`${r.row}-skus`} className="border-t" style={{ borderColor: 'var(--border)', background: 'var(--surface2)' }}>
                          <td colSpan={5} className="px-6 py-3">
                            <div className="flex flex-wrap gap-2">
                              {Object.entries(skus).map(([size, sku]) => {
                                const isEditing = editingCell?.rowIdx === i && editingCell?.size === size
                                return (
                                  <span key={size} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono group"
                                    style={{ borderColor: 'var(--border2)', background: 'var(--surface)', color: 'var(--text2)' }}>
                                    <span style={{ color: 'var(--text3)' }}>{size}</span>
                                    <span>·</span>
                                    {isEditing ? (
                                      <input
                                        autoFocus
                                        className="rounded px-1 py-0 text-xs font-mono border outline-none w-28"
                                        style={{ borderColor: 'var(--accent)', background: 'var(--surface)', color: 'var(--text)' }}
                                        value={editValue}
                                        onChange={e => setEditValue(e.target.value)}
                                        onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') cancelEdit() }}
                                        onBlur={commitEdit}
                                      />
                                    ) : (
                                      <>
                                        <span style={{ color: 'var(--text)' }}>{sku}</span>
                                        <button
                                          onClick={() => startEdit(i, size, sku)}
                                          className="opacity-0 group-hover:opacity-100 transition-opacity text-xs leading-none"
                                          style={{ color: 'var(--text3)' }}
                                          title="Edit SKU"
                                        >✏️</button>
                                      </>
                                    )}
                                  </span>
                                )
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}
