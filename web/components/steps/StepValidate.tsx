'use client'

import React, { useState } from 'react'
import { useWizard } from '@/context/wizard'
import type { ValidationResult } from '@/context/wizard'
import Card from '@/components/ui/Card'
import { IconSearch, IconLoader, IconAlert, IconCheck, IconChevronRight, IconShield } from '@/components/ui/icons'
import { motion, AnimatePresence } from 'framer-motion'
import { spring, fadeUp, listItem, stagger } from '@/lib/motion'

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
    <Card icon={<IconSearch size={18} />} title="Step 2 · Validate" subtitle="Read-only checks against your live Shopify store — no writes">

      <motion.button
        onClick={runValidation}
        disabled={loading}
        whileHover={loading ? undefined : { y: -2 }}
        whileTap={loading ? undefined : { scale: 0.97 }}
        transition={spring}
        className="btn-primary inline-flex items-center gap-2 mb-5"
      >
        {loading ? (
          <>
            <span className="spin inline-flex"><IconLoader size={16} /></span>
            Validating…
          </>
        ) : (
          <>
            <IconSearch size={16} />
            {val ? 'Re-run checks' : 'Run pre-flight checks'}
          </>
        )}
      </motion.button>

      {/* Skeleton shaped like the results layout while first validation runs */}
      {loading && !val && (
        <div className="mb-5" aria-hidden>
          <div className="grid grid-cols-3 gap-3 mb-5">
            {[0, 1, 2].map(i => (
              <div key={i} className="skeleton h-[74px] rounded-xl" />
            ))}
          </div>
          <div className="space-y-2">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className="skeleton h-11 rounded-lg" />
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="tag-error mb-5 flex items-start gap-2.5 text-sm rounded-xl px-4 py-3"
          >
            <span className="mt-0.5 flex-shrink-0"><IconAlert size={16} /></span>
            <span>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Empty state — nothing checked yet */}
      {!val && !loading && !error && (
        <div
          className="flex flex-col items-center gap-1.5 py-10 text-center rounded-xl border border-dashed"
          style={{ borderColor: 'var(--border-mid)' }}
        >
          <span style={{ color: 'var(--text-tertiary)' }}><IconShield size={24} /></span>
          <p className="microlabel">No checks run yet</p>
          <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
            Runs read-only lookups against your store — nothing is written.
          </p>
        </div>
      )}

      {val && (
        <motion.div variants={stagger()} initial="hidden" animate="visible">
          {errCount === 0 && (
            <motion.div
              variants={fadeUp}
              className="flex items-center gap-2.5 px-4 py-3 rounded-xl border mb-5 text-sm"
              style={{ background: 'var(--success-bg)', borderColor: 'var(--success-mid)', color: 'var(--success-text)' }}
            >
              <IconCheck size={16} />
              <span>
                All <span className="mono-num">{val.length}</span> product{val.length !== 1 ? 's' : ''} passed — ready for Step 3.
              </span>
            </motion.div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            {[
              { label: 'Valid',  value: okCount,    color: 'var(--success-text)', bg: 'var(--success-bg)' },
              { label: 'Issues', value: errCount,   color: 'var(--error-text)',   bg: 'var(--error-bg)' },
              { label: 'Total',  value: val.length, color: 'var(--text-primary)', bg: 'var(--bg-muted)' },
            ].map(({ label, value, color, bg }) => (
              <motion.div
                key={label}
                variants={listItem}
                className="rounded-xl p-3 text-center border"
                style={{ background: bg, borderColor: 'var(--border-soft)' }}
              >
                <div className="text-2xl font-bold mono-num" style={{ color }}>{value}</div>
                <div className="microlabel mt-1">{label}</div>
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
                  variants={listItem}
                  className="rounded-xl border px-4 py-3"
                  style={{
                    borderColor: r.issues.length ? 'var(--error-mid)' : 'var(--border-soft)',
                    background:  r.issues.length ? 'var(--error-bg)' : 'var(--bg-muted)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{r.product}</p>
                      <p className="microlabel mt-0.5">Row <span className="mono-num">{r.row}</span></p>
                    </div>
                    <span className={`tag ${r.issues.length ? 'tag-error' : 'tag-success'} inline-flex items-center gap-1 flex-shrink-0`}>
                      {r.issues.length ? <IconAlert size={11} /> : <IconCheck size={11} />}
                      {r.issues.length ? `${r.issues.length} issue${r.issues.length > 1 ? 's' : ''}` : 'OK'}
                    </span>
                  </div>
                  {r.issues.map((issue, j) => (
                    <p key={j} className="text-xs mt-1.5 flex items-start gap-1" style={{ color: 'var(--error-text)' }}>
                      <span className="flex-shrink-0">·</span> {issue}
                    </p>
                  ))}
                  {skus && (
                    <>
                      <button
                        onClick={() => toggleRow(i)}
                        className="mt-2 text-xs flex items-center gap-1"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <IconChevronRight size={12} className={`transition-transform ${collapsed ? '' : 'rotate-90'}`} />
                        {collapsed ? 'Show' : 'Hide'} SKUs (<span className="mono-num">{Object.keys(skus).length}</span>)
                      </button>
                      <AnimatePresence>
                        {!collapsed && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mt-2 rounded-lg overflow-hidden border"
                            style={{ borderColor: 'var(--border-primary)' }}
                          >
                            <table className="w-full text-xs">
                              <thead>
                                <tr style={{ background: 'var(--bg-muted)' }}>
                                  <th className="microlabel px-3 py-1.5 text-left">Size</th>
                                  <th className="microlabel px-3 py-1.5 text-left">SKU</th>
                                  <th className="px-3 py-1.5" />
                                </tr>
                              </thead>
                              <tbody>
                                {Object.entries(skus).map(([size, sku]) => {
                                  const isEditing = editingCell?.rowIdx === i && editingCell?.size === size
                                  return (
                                    <tr key={size} className="border-t" style={{ borderColor: 'var(--border-soft)' }}>
                                      <td className="px-3 py-1.5" style={{ color: 'var(--text-secondary)' }}>{size}</td>
                                      <td className="mono-num px-3 py-1.5" style={{ color: 'var(--text-primary)' }}>
                                        {isEditing ? (
                                          <input
                                            autoFocus
                                            className="input mono-num w-full py-0.5 text-xs"
                                            value={editValue}
                                            onChange={e => setEditValue(e.target.value)}
                                            onKeyDown={e => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') cancelEdit() }}
                                            onBlur={commitEdit}
                                          />
                                        ) : sku}
                                      </td>
                                      <td className="px-3 py-1.5 text-right">
                                        {!isEditing && (
                                          <button onClick={() => startEdit(i, size, sku)} className="microlabel" title="Edit SKU">edit</button>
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
          <motion.div variants={fadeUp} className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: 'var(--bg-muted)' }}>
                  {['Row', 'Product', 'Status', 'Issues', 'SKUs'].map(h => (
                    <th key={h} className="microlabel px-4 py-3 text-left">{h}</th>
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
                        <td className="mono-num px-4 py-3 text-xs" style={{ color: 'var(--text-tertiary)' }}>{r.row}</td>
                        <td className="px-4 py-3 font-medium" style={{ color: 'var(--text-primary)' }}>{r.product}</td>
                        <td className="px-4 py-3">
                          <span className={`tag ${r.issues.length ? 'tag-error' : 'tag-success'} inline-flex items-center gap-1`}>
                            {r.issues.length ? <IconAlert size={11} /> : <IconCheck size={11} />}
                            {r.issues.length ? 'Issues' : 'OK'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {r.issues.join(' · ') || <span style={{ color: 'var(--text-tertiary)' }}>—</span>}
                        </td>
                        <td className="px-4 py-3">
                          {skus ? (
                            <button
                              onClick={() => toggleRow(i)}
                              className="btn-ghost text-xs flex items-center gap-1 px-2.5 py-1"
                            >
                              <IconChevronRight size={12} className={`transition-transform ${collapsed ? '' : 'rotate-90'}`} />
                              {collapsed ? 'Show' : 'Hide'} <span className="mono-num">{Object.keys(skus).length}</span> SKUs
                            </button>
                          ) : (
                            <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>—</span>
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
                            className="border-t"
                            style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-muted)' }}
                          >
                            <td colSpan={5} className="px-6 py-3">
                              <div className="flex flex-wrap gap-2">
                                {Object.entries(skus).map(([size, sku]) => {
                                  const isEditing = editingCell?.rowIdx === i && editingCell?.size === size
                                  return (
                                    <span key={size} className="mono-num inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs"
                                      style={{ borderColor: 'var(--border-mid)', background: 'var(--bg-white)', color: 'var(--text-secondary)' }}>
                                      <span style={{ color: 'var(--text-tertiary)' }}>{size}</span>
                                      <span>·</span>
                                      {isEditing ? (
                                        <input
                                          autoFocus
                                          className="input mono-num rounded px-1 py-0 text-xs w-28"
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
                                            className="microlabel leading-none"
                                            title="Edit SKU"
                                          >edit</button>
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
          </motion.div>
        </motion.div>
      )}
    </Card>
  )
}
