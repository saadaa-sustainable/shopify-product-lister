'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X, Check, Palette, ChevronUp, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Input } from '@/components/ui/Input'
import { EmptyState } from '@/components/ui/EmptyState'
import { colorAbbr } from '@/lib/sku-generator'
import { ProductGrid } from './ProductGrid'
import { ProgressPanel } from './ProgressPanel'
import type { Product, ColorRow } from './types'

interface Props {
  products: Product[]
  ncSelected: Set<string>
  ncError: string | null
  ncResult: { success: number; failed: number; errors?: string[] } | null
  // color form
  showColorForm: boolean
  colorRows: ColorRow[]
  collapsedSkuRows: Set<string>
  editingSkuCell: { rowId: string; size: string } | null
  tagPrefix: string | null
  allSizes: string[]
  // progress
  ncDuplicating: boolean
  ncPct: number
  ncDoneProducts: number
  ncTotal: number
  ncCurrentProduct: string
  ncPhaseMsg: string
  ncCurrentColor: string
  ncColorIndex: number
  ncColorTotal: number
  ncPhase: number
  phaseLabels: string[]
  // helpers (pure, from page)
  parseRgbPreview: (val: string) => string | null
  getRowFinalSkus: (row: ColorRow) => Record<string, string>
  // handlers
  onToggleSelect: (gid: string) => void
  onToggleSelectAll: () => void
  onToggleShowColorForm: () => void
  onUpdateColorRow: (id: string, updates: Partial<ColorRow>) => void
  onAddColorRow: () => void
  onRemoveColorRow: (id: string) => void
  onToggleSkuRow: (id: string) => void
  onSetEditingSkuCell: (cell: { rowId: string; size: string } | null) => void
  onLaunchSubmit: () => void
}

/** New-color-launch mode UI. Pure presentation — page owns all state/fetches. */
export function ColorLaunchView({
  products,
  ncSelected,
  ncError,
  ncResult,
  showColorForm,
  colorRows,
  collapsedSkuRows,
  editingSkuCell,
  tagPrefix,
  allSizes,
  ncDuplicating,
  ncPct,
  ncDoneProducts,
  ncTotal,
  ncCurrentProduct,
  ncPhaseMsg,
  ncCurrentColor,
  ncColorIndex,
  ncColorTotal,
  ncPhase,
  phaseLabels,
  parseRgbPreview,
  getRowFinalSkus,
  onToggleSelect,
  onToggleSelectAll,
  onToggleShowColorForm,
  onUpdateColorRow,
  onAddColorRow,
  onRemoveColorRow,
  onToggleSkuRow,
  onSetEditingSkuCell,
  onLaunchSubmit,
}: Props) {
  return (
    <>
      {ncError && (
        <div className="px-4 py-3 rounded-lg text-sm flex items-center gap-2" role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <X className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{ncError}</span>
        </div>
      )}

      {ncResult && (
        <div className="space-y-2">
          <div className="px-4 py-3 rounded-lg text-sm flex items-start gap-2" style={{ background: 'var(--success-bg)', color: 'var(--success-text)', fontVariantNumeric: 'tabular-nums' }}>
            <Check className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Created {ncResult.success} product(s) as draft.
              {ncResult.failed > 0 && ` ${ncResult.failed} failed.`}
            </span>
          </div>
          {ncResult.errors && ncResult.errors.length > 0 && (
            <div className="px-4 py-3 rounded-lg text-sm space-y-1" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
              <p className="font-medium">Errors:</p>
              <ul className="list-disc list-inside text-xs">
                {ncResult.errors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {products.length > 0 && (
        <div className="card p-4 sm:p-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={ncSelected.size === products.length && products.length > 0}
                  onChange={onToggleSelectAll}
                  aria-label="Select all products"
                />
                <span className="text-sm font-medium" style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                  {products.length} product(s){ncSelected.size > 0 && ` · ${ncSelected.size} selected`}
                </span>
              </div>
              <Button
                variant={ncSelected.size ? 'primary' : 'secondary'}
                size="md"
                onClick={onToggleShowColorForm}
                disabled={!ncSelected.size}
              >
                {showColorForm ? 'Hide Colors' : `Add Colors (${ncSelected.size} products)`}
              </Button>
            </div>

            <AnimatePresence initial={false}>
              {showColorForm && ncSelected.size > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="p-3 sm:p-4 rounded-xl border space-y-3"
                  style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-soft)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Color List</h3>
                      <p className="text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                        {colorRows.length} color(s) × {ncSelected.size} product(s) = <strong style={{ color: 'var(--accent-yellow)' }}>{colorRows.length * ncSelected.size} duplicates</strong>
                        {tagPrefix && <span> · prefix: <span className="font-mono" style={{ color: 'var(--accent-yellow)' }}>{tagPrefix}</span></span>}
                      </p>
                    </div>
                  </div>

                  {/* Color rows */}
                  <div className="space-y-2">
                    {colorRows.map((row, rowIdx) => {
                      const swatch = parseRgbPreview(row.colorValue)
                      const finalSkus = getRowFinalSkus(row)
                      const isExpanded = !collapsedSkuRows.has(row.id)
                      const skuCount = Object.keys(finalSkus).length

                      return (
                        <div
                          key={row.id}
                          className="rounded-lg border overflow-hidden"
                          style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-white)' }}
                        >
                          {/* Row header */}
                          <div className="flex items-center gap-2 px-3 py-2">
                            <span className="text-[10px] font-bold w-5 text-center flex-shrink-0" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                              {rowIdx + 1}
                            </span>

                            {/* Swatch */}
                            <div
                              className="w-6 h-6 rounded-full border flex-shrink-0 transition-all duration-200"
                              style={{
                                background: swatch ?? 'transparent',
                                borderColor: swatch ? 'var(--border-strong)' : 'var(--border-soft)',
                                backgroundImage: swatch ? 'none' : 'repeating-linear-gradient(45deg, var(--border-soft) 0, var(--border-soft) 2px, transparent 2px, transparent 6px)',
                              }}
                            />

                            {/* Color name */}
                            <Input
                              type="text"
                              value={row.colorName}
                              onChange={e => {
                                const name = e.target.value
                                onUpdateColorRow(row.id, {
                                  colorName: name,
                                  skuSuffix: name.trim() ? colorAbbr(name) : row.skuSuffix,
                                  editedSkus: name.trim() !== row.colorName.trim() ? {} : row.editedSkus,
                                })
                              }}
                              placeholder="Color name…"
                              className="flex-1 min-w-0 text-xs"
                              style={{ padding: '4px 8px' }}
                              aria-label="Color name"
                            />

                            {/* RGB value */}
                            <Input
                              type="text"
                              value={row.colorValue}
                              onChange={e => onUpdateColorRow(row.id, { colorValue: e.target.value })}
                              placeholder="rgb(R,G,B)"
                              className="w-28 sm:w-36 text-xs font-mono"
                              style={{ padding: '4px 8px', borderColor: swatch ? undefined : row.colorValue ? 'var(--warning-mid)' : undefined }}
                              aria-label="Color RGB value"
                            />

                            {/* SKU suffix */}
                            <Input
                              type="text"
                              value={row.skuSuffix}
                              onChange={e => onUpdateColorRow(row.id, {
                                skuSuffix: e.target.value.toUpperCase().replace(/[^A-Z]/g, ''),
                                editedSkus: {},
                              })}
                              placeholder="BP"
                              maxLength={6}
                              className="w-12 text-xs font-mono uppercase text-center"
                              style={{ padding: '4px 8px' }}
                              aria-label="SKU suffix"
                            />

                            {/* SKU toggle */}
                            {skuCount > 0 && (
                              <button
                                onClick={() => onToggleSkuRow(row.id)}
                                className="text-[10px] px-2 py-1 rounded-md flex-shrink-0 transition font-medium inline-flex items-center gap-1"
                                aria-expanded={isExpanded}
                                aria-label={`${isExpanded ? 'Hide' : 'Show'} SKUs`}
                                style={{ background: isExpanded ? 'var(--accent-soft)' : 'var(--bg-muted)', color: isExpanded ? 'var(--accent-yellow)' : 'var(--text-tertiary)' }}
                              >
                                {isExpanded
                                  ? <><ChevronUp className="w-3 h-3" aria-hidden="true" /> SKUs</>
                                  : <><ChevronDown className="w-3 h-3" aria-hidden="true" /> {skuCount}</>}
                              </button>
                            )}

                            {/* Remove */}
                            {colorRows.length > 1 && (
                              <button
                                onClick={() => onRemoveColorRow(row.id)}
                                className="p-1 rounded-md flex-shrink-0 hover:opacity-80 transition"
                                aria-label="Remove color"
                                style={{ color: 'var(--error-text)', background: 'var(--error-bg)' }}
                              >
                                <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3" aria-hidden="true">
                                  <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L9.06 8l3.22 3.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L8 9.06l-3.22 3.22a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06Z"/>
                                </svg>
                              </button>
                            )}
                          </div>

                          {/* SKU table (expanded) */}
                          {isExpanded && skuCount > 0 && (
                            <div className="px-3 pb-3 pt-1 border-t" style={{ borderColor: 'var(--border-soft)' }}>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                {allSizes.map(size => {
                                  const sku = finalSkus[size] ?? ''
                                  const isEditing = editingSkuCell?.rowId === row.id && editingSkuCell?.size === size
                                  return (
                                    <div
                                      key={size}
                                      className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border"
                                      style={{
                                        borderColor: isEditing ? 'var(--accent-yellow)' : 'var(--border-soft)',
                                        background: isEditing ? 'var(--accent-soft)' : 'var(--bg-surface)',
                                      }}
                                    >
                                      <span className="text-[10px] font-bold w-6 text-center flex-shrink-0" style={{ color: 'var(--text-tertiary)' }}>{size}</span>
                                      {isEditing ? (
                                        <input
                                          autoFocus
                                          type="text"
                                          value={row.editedSkus[size] ?? sku}
                                          onChange={e => onUpdateColorRow(row.id, { editedSkus: { ...row.editedSkus, [size]: e.target.value.toUpperCase() } })}
                                          onBlur={() => onSetEditingSkuCell(null)}
                                          onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') onSetEditingSkuCell(null) }}
                                          className="flex-1 min-w-0 text-[10px] font-mono bg-transparent outline-none"
                                          style={{ color: 'var(--text-primary)' }}
                                          aria-label={`SKU for size ${size}`}
                                        />
                                      ) : (
                                        <button
                                          onClick={() => onSetEditingSkuCell({ rowId: row.id, size })}
                                          className="flex-1 min-w-0 text-left text-[10px] font-mono truncate hover:opacity-70 transition"
                                          style={{ color: sku ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                                        >
                                          {sku || '—'}
                                        </button>
                                      )}
                                      <button
                                        onClick={() => onSetEditingSkuCell({ rowId: row.id, size })}
                                        className="flex-shrink-0 opacity-40 hover:opacity-100 transition"
                                        aria-label={`Edit SKU for size ${size}`}
                                        style={{ color: 'var(--text-tertiary)' }}
                                      >
                                        <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3" aria-hidden="true">
                                          <path d="M11.013 1.427a1.75 1.75 0 0 1 2.474 0l1.086 1.086a1.75 1.75 0 0 1 0 2.474l-8.61 8.61c-.21.21-.47.364-.756.445l-3.251.93a.75.75 0 0 1-.927-.928l.929-3.25c.081-.286.235-.547.445-.758l8.61-8.61Zm1.414 1.06a.25.25 0 0 0-.354 0L10.811 3.75l1.439 1.44 1.263-1.263a.25.25 0 0 0 0-.354l-1.086-1.086ZM11.189 6.25 9.75 4.81 3.44 11.12a.558.558 0 0 0-.107.181l-.652 2.281 2.28-.651a.558.558 0 0 0 .182-.107L11.19 6.25Z"/>
                                        </svg>
                                      </button>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {/* Add color button */}
                  <button
                    onClick={onAddColorRow}
                    className="w-full py-2 rounded-lg border-dashed border text-xs font-medium transition hover:opacity-80"
                    style={{ borderColor: 'var(--accent-yellow)', color: 'var(--accent-yellow)', background: 'transparent' }}
                  >
                    + Add Another Color
                  </button>

                  {/* Launch button */}
                  <div className="flex justify-end pt-1">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={onLaunchSubmit}
                      loading={ncDuplicating}
                      className="w-full sm:w-auto"
                    >
                      {ncDuplicating
                        ? `Launching… (${ncDoneProducts}/${ncTotal})`
                        : `Launch ${colorRows.length} color(s) × ${ncSelected.size} product(s)`}
                    </Button>
                  </div>

                  {/* Progress */}
                  <AnimatePresence>
                    {ncDuplicating && (
                      <ProgressPanel
                        pct={ncPct}
                        title={ncCurrentProduct || 'Starting…'}
                        detail={`${ncPhaseMsg || 'Preparing…'}${ncColorTotal > 1 ? ` · Color ${ncColorIndex}/${ncColorTotal}` : ''} · ${ncDoneProducts + 1}/${ncTotal}`}
                        badge={ncCurrentColor || undefined}
                        phaseLabels={phaseLabels}
                        currentPhase={ncPhase}
                      />
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>

            <ProductGrid products={products} activeSelected={ncSelected} onToggle={onToggleSelect} />
          </div>
        </div>
      )}

      {products.length === 0 && (
        <div className="card p-4 sm:p-5">
          <EmptyState
            icon={<Palette className="w-7 h-7" aria-hidden="true" />}
            title="No products yet"
            hint="Search by tag to find a product family, then add colors to launch."
          />
        </div>
      )}
    </>
  )
}
