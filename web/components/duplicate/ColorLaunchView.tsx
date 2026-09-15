'use client'

import { useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Check, Palette, ChevronUp, ChevronDown, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Input } from '@/components/ui/Input'
import { EmptyState } from '@/components/ui/EmptyState'
import { colorAbbr } from '@/lib/sku-generator'
import { COLOR_GROUP_LIST, colorGroup } from '@/lib/color'
import { ColorCombobox, type ColorOption } from './ColorCombobox'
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
  /** Colour name (lower-cased) → rgb, from the colours already used in the shop. */
  library: Record<string, string>
  /** Picking an existing colour fills its rgb in; the page owns that. */
  onPickLibraryColor: (rowId: string, o: ColorOption) => void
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
  library,
  onPickLibraryColor,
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
  // The library arrives keyed by the lower-cased name; the picker shows it title-cased.
  const libraryOptions: ColorOption[] = useMemo(
    () => Object.entries(library)
      .map(([name, rgb]) => ({ name: name.replace(/\b\w/g, c => c.toUpperCase()), rgb }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [library]
  )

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
        <div className="solid-card p-4 sm:p-5 transition-transform duration-200 hover:-translate-y-0.5">
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={ncSelected.size === products.length && products.length > 0}
                  onChange={onToggleSelectAll}
                  aria-label="Select all products"
                />
                <span className="text-sm font-medium" style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                  {products.length} product(s){ncSelected.size > 0 && `, ${ncSelected.size} selected`}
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
                      <p className="text-xs mt-1" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                        {colorRows.length} color(s) × {ncSelected.size} product(s) = <strong style={{ color: 'var(--text-link)' }}>{colorRows.length * ncSelected.size} duplicates</strong>
                        {tagPrefix && <span>, prefix: <span className="font-mono" style={{ color: 'var(--text-link)' }}>{tagPrefix}</span></span>}
                        <span className="block mt-0.5">
                          Expand SKUs to set the colour tag and opening stock per size (blank = 0).
                          {Object.keys(library).length > 0 && ` A name the shop already uses fills its rgb in from the ${Object.keys(library).length} colours on file.`}
                        </span>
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
                            <span className="text-xs font-bold w-5 text-center flex-shrink-0" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                              {rowIdx + 1}
                            </span>

                            {/* Swatch */}
                            <div
                              className="w-6 h-6 rounded-full border flex-shrink-0 transition-opacity duration-200"
                              style={{
                                background: swatch ?? 'transparent',
                                borderColor: swatch ? 'var(--border-strong)' : 'var(--border-soft)',
                                backgroundImage: swatch ? 'none' : 'repeating-linear-gradient(45deg, var(--border-soft) 0, var(--border-soft) 2px, transparent 2px, transparent 6px)',
                              }}
                            />

                            {/* Color name — searches the colours already on file, each with
                                its swatch, and takes a brand-new name just as happily. */}
                            <span className="relative flex-1 min-w-0">
                              <ColorCombobox
                                value={row.colorName}
                                options={libraryOptions}
                                placeholder="Search or type a colour…"
                                className="w-full text-xs rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                style={{ padding: '5px 8px', borderColor: 'var(--border-soft)', background: 'var(--bg-white)', color: 'var(--text-primary)' }}
                                onType={name => onUpdateColorRow(row.id, {
                                  colorName: name,
                                  skuSuffix: name.trim() ? colorAbbr(name) : row.skuSuffix,
                                  editedSkus: name.trim() !== row.colorName.trim() ? {} : row.editedSkus,
                                })}
                                onPick={o => onPickLibraryColor(row.id, o)}
                              />
                            </span>

                            {/* RGB value — filled from the colour library when the name is one
                                we already sell, and editable either way. */}
                            <span className="relative flex-shrink-0">
                              <Input
                                type="text"
                                value={row.colorValue}
                                onChange={e => onUpdateColorRow(row.id, { colorValue: e.target.value })}
                                placeholder="rgb(R,G,B)"
                                className="w-28 sm:w-36 text-xs font-mono"
                                style={{
                                  padding: '4px 8px',
                                  paddingRight: row.valueAuto ? 34 : undefined,
                                  borderColor: row.valueAuto ? 'var(--success-mid)' : swatch ? undefined : row.colorValue ? 'var(--warning-mid)' : undefined,
                                }}
                                aria-label="Color RGB value"
                                title={row.valueAuto ? 'Taken from a colour the shop already uses — edit to override' : undefined}
                              />
                              {row.valueAuto && (
                                <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] font-bold uppercase tracking-wide rounded px-1 py-0.5"
                                  style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>
                                  auto
                                </span>
                              )}
                            </span>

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

                            {/* Colour-family tag (guessed, overridable) */}
                            <select
                              value={row.group ?? ''}
                              onChange={e => onUpdateColorRow(row.id, { group: e.target.value })}
                              className="text-xs rounded-md border flex-shrink-0"
                              style={{ padding: '4px 6px', borderColor: 'var(--border-soft)', background: 'var(--bg-white)', color: 'var(--text-primary)' }}
                              aria-label="Colour family tag"
                              title="The storefront colour filter tag this product gets"
                            >
                              <option value="">
                                {`auto${row.colorName || row.colorValue ? ` · ${colorGroup(row.colorName, row.colorValue) ?? '?'}` : ''}`}
                              </option>
                              {COLOR_GROUP_LIST.map(g => <option key={g} value={g}>{g}</option>)}
                            </select>

                            {/* SKU toggle */}
                            {skuCount > 0 && (
                              <button
                                onClick={() => onToggleSkuRow(row.id)}
                                className="text-xs px-2 py-1 rounded-md flex-shrink-0 transition font-medium inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                aria-expanded={isExpanded}
                                aria-label={`${isExpanded ? 'Hide' : 'Show'} SKUs`}
                                style={{ background: isExpanded ? 'var(--brand-tint)' : 'var(--bg-muted)', color: isExpanded ? 'var(--text-link)' : 'var(--text-tertiary)' }}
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
                                <X className="w-3 h-3" aria-hidden="true" />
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
                                        borderColor: isEditing ? 'var(--brand-primary)' : 'var(--border-soft)',
                                        background: isEditing ? 'var(--brand-tint)' : 'var(--bg-surface)',
                                      }}
                                    >
                                      <span className="text-xs font-bold w-6 text-center flex-shrink-0" style={{ color: 'var(--text-tertiary)' }}>{size}</span>
                                      {isEditing ? (
                                        <input
                                          autoFocus
                                          type="text"
                                          value={row.editedSkus[size] ?? sku}
                                          onChange={e => onUpdateColorRow(row.id, { editedSkus: { ...row.editedSkus, [size]: e.target.value.toUpperCase() } })}
                                          onBlur={() => onSetEditingSkuCell(null)}
                                          onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') onSetEditingSkuCell(null) }}
                                          className="flex-1 min-w-0 text-xs font-mono bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                          style={{ color: 'var(--text-primary)' }}
                                          aria-label={`SKU for size ${size}`}
                                        />
                                      ) : (
                                        <button
                                          onClick={() => onSetEditingSkuCell({ rowId: row.id, size })}
                                          className="flex-1 min-w-0 text-left text-xs font-mono truncate hover:opacity-70 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                          style={{ color: sku ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                                        >
                                          {sku || 'Not set'}
                                        </button>
                                      )}
                                      <input
                                        type="number"
                                        min={0}
                                        value={row.stock?.[size] ?? ''}
                                        onChange={e => onUpdateColorRow(row.id, { stock: { ...(row.stock ?? {}), [size]: e.target.value.replace(/[^0-9]/g, '') } })}
                                        placeholder="0"
                                        className="w-12 text-xs text-right bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded"
                                        style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}
                                        aria-label={`Opening stock for size ${size}`}
                                        title="Opening stock for this size"
                                      />
                                      <button
                                        onClick={() => onSetEditingSkuCell({ rowId: row.id, size })}
                                        className="flex-shrink-0 opacity-40 hover:opacity-100 transition"
                                        aria-label={`Edit SKU for size ${size}`}
                                        style={{ color: 'var(--text-tertiary)' }}
                                      >
                                        <Pencil className="w-3 h-3" aria-hidden="true" />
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
                    style={{ borderColor: 'var(--brand-primary)', color: 'var(--text-link)', background: 'transparent' }}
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
                        detail={`${ncPhaseMsg || 'Preparing…'}${ncColorTotal > 1 ? `, color ${ncColorIndex}/${ncColorTotal}` : ''}, ${ncDoneProducts + 1}/${ncTotal}`}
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
        <div className="solid-card p-4 sm:p-5">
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
