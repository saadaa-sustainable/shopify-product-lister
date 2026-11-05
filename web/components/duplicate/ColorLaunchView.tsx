'use client'

import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { AnimatePresence } from 'framer-motion'
import { X, Check, ChevronUp, ChevronDown, Pencil } from 'lucide-react'
import { Panel } from '@/components/kit'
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
  /** Rendered between the results grid and the colour list (the family preview). */
  between?: ReactNode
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
  between,
}: Props) {
  // The library arrives keyed by the lower-cased name; the picker shows it title-cased.
  const libraryOptions: ColorOption[] = useMemo(
    () => Object.entries(library)
      .map(([name, rgb]) => ({ name: name.replace(/\b\w/g, c => c.toUpperCase()), rgb }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [library]
  )

  const allOn = ncSelected.size === products.length && products.length > 0
  const label = (text: string) => <span className="k-cap">{text}</span>

  return (
    <>
      {ncError && (
        <div className="flex items-center gap-2 rounded-[14px] px-4 py-3 text-sm" role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <X className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>{ncError}</span>
        </div>
      )}

      {ncResult && (
        <div className="space-y-2">
          <div className="flex items-start gap-2 rounded-[14px] px-4 py-3 text-sm font-semibold tabular-nums" style={{ background: 'color-mix(in srgb, var(--k-green) 14%, var(--k-paper))', color: 'var(--k-green)' }}>
            <Check className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>
              Created {ncResult.success} product(s) as draft.
              {ncResult.failed > 0 && ` ${ncResult.failed} failed.`}
            </span>
          </div>
          {ncResult.errors && ncResult.errors.length > 0 && (
            <div className="space-y-1 rounded-[14px] px-4 py-3 text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
              <p className="font-medium">Errors:</p>
              <ul className="list-inside list-disc text-xs">
                {ncResult.errors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {products.length > 0 ? (
        <section className="flex flex-col gap-3" aria-label="Search results">
          <div className="flex flex-wrap items-center gap-[10px]">
            <span className="k-cap">{products.length} product{products.length === 1 ? '' : 's'}{tagPrefix ? ` · ${tagPrefix}` : ''}</span>
            <span className="h-px flex-1 bg-[var(--k-line-3)]" />
            <button type="button" onClick={onToggleSelectAll} aria-pressed={allOn} className="k-btn">{allOn ? 'Clear all' : 'Select all'}</button>
            <span className="text-[12.5px] font-semibold tabular-nums">{ncSelected.size} selected</span>
            <button type="button" onClick={onToggleShowColorForm} disabled={!ncSelected.size} aria-expanded={showColorForm} className={`k-btn ${ncSelected.size ? 'k-btn--y' : ''}`}>
              {showColorForm ? 'Hide colours' : `Add colours (${ncSelected.size} product${ncSelected.size === 1 ? '' : 's'})`}
            </button>
          </div>
          <ProductGrid products={products} activeSelected={ncSelected} onToggle={onToggleSelect} />
        </section>
      ) : (
        <Panel soft glyph="swatch" title="No products yet" sub="Type a family code above, or search by tag, to find a product family — then add colours to launch." />
      )}

      {between}

      {showColorForm && ncSelected.size > 0 && (
        <Panel id="colours" className="k-rise scroll-mt-16" glyph="spark" title="Colour list"
          sub={<>
            {colorRows.length} colour{colorRows.length === 1 ? '' : 's'} × {ncSelected.size} product{ncSelected.size === 1 ? '' : 's'} = <b className="text-[var(--k-ink)]">{colorRows.length * ncSelected.size} duplicate{colorRows.length * ncSelected.size === 1 ? '' : 's'}</b>
            {tagPrefix && <> · prefix <span className="font-[family-name:var(--k-mono)] text-[var(--k-brown)]">{tagPrefix}</span></>}
          </>}>
          <p className="mb-3 mt-0 text-[12px] text-[var(--k-mute)]">
            Expand SKUs to set the colour tag and opening stock per size (blank = 0).
            {Object.keys(library).length > 0 && ` A name the shop already uses fills its rgb in from the ${Object.keys(library).length} colours on file.`}
          </p>

          <div className="flex flex-col gap-[10px]">
            {colorRows.map((row, rowIdx) => {
              const swatch = parseRgbPreview(row.colorValue)
              const finalSkus = getRowFinalSkus(row)
              const isExpanded = !collapsedSkuRows.has(row.id)
              const skuCount = Object.keys(finalSkus).length

              return (
                <div key={row.id} className="rounded-[16px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] p-3">
                  <div className="flex flex-wrap items-end gap-[10px]">
                    <span className="relative h-[42px] w-[42px] flex-none rounded-[12px] border-[1.5px] border-dashed border-[var(--k-line-hover)]"
                      style={swatch ? { background: swatch, borderStyle: 'solid', borderColor: 'rgba(22,21,19,.25)' } : { background: 'repeating-linear-gradient(45deg, var(--k-paper) 0 6px, var(--k-track) 6px 12px)' }}>
                      <span className="absolute -left-1.5 -top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#161513] text-[10px] font-semibold text-[#F0C61E]">{rowIdx + 1}</span>
                    </span>

                    {/* Colour name — searches the colours already on file, each with its swatch,
                        and takes a brand-new name just as happily. */}
                    <label className="flex min-w-0 flex-col gap-[4px]" style={{ flex: '1 1 180px' }}>
                      {label('Colour name')}
                      <ColorCombobox
                        value={row.colorName}
                        options={libraryOptions}
                        placeholder="Search or type a colour…"
                        className="k-field"
                        onType={name => onUpdateColorRow(row.id, {
                          colorName: name,
                          skuSuffix: name.trim() ? colorAbbr(name) : row.skuSuffix,
                          editedSkus: name.trim() !== row.colorName.trim() ? {} : row.editedSkus,
                        })}
                        onPick={o => onPickLibraryColor(row.id, o)}
                      />
                    </label>

                    {/* RGB value — filled from the colour library when the name is one we
                        already sell, and editable either way. */}
                    <label className="relative flex min-w-0 flex-col gap-[4px]" style={{ flex: '1 1 130px' }}>
                      {label('Value')}
                      <input
                        type="text"
                        value={row.colorValue}
                        onChange={e => onUpdateColorRow(row.id, { colorValue: e.target.value })}
                        placeholder="rgb(R,G,B)"
                        className="k-field font-[family-name:var(--k-mono)] !text-[13px]"
                        style={{
                          paddingRight: row.valueAuto ? 44 : undefined,
                          borderColor: row.valueAuto ? 'var(--k-green)' : swatch ? undefined : row.colorValue ? 'var(--k-tone-amber)' : undefined,
                        }}
                        aria-label="Color RGB value"
                        title={row.valueAuto ? 'Taken from a colour the shop already uses — edit to override' : undefined}
                      />
                      {row.valueAuto && (
                        <span className="pointer-events-none absolute bottom-[12px] right-2 rounded px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                          style={{ background: 'color-mix(in srgb, var(--k-green) 14%, var(--k-paper))', color: 'var(--k-green)' }}>
                          auto
                        </span>
                      )}
                    </label>

                    <label className="flex min-w-0 flex-col gap-[4px]" style={{ flex: '0 1 90px' }}>
                      {label('SKU suffix')}
                      <input
                        type="text"
                        value={row.skuSuffix}
                        onChange={e => onUpdateColorRow(row.id, {
                          skuSuffix: e.target.value.toUpperCase().replace(/[^A-Z]/g, ''),
                          editedSkus: {},
                        })}
                        placeholder="BP"
                        maxLength={6}
                        className="k-field text-center font-[family-name:var(--k-mono)] !text-[13px] uppercase"
                        aria-label="SKU suffix"
                      />
                    </label>

                    {/* Colour-family tag (guessed, overridable) */}
                    <label className="flex min-w-0 flex-col gap-[4px]" style={{ flex: '1 1 130px' }}>
                      {label('Colour family')}
                      <select
                        value={row.group ?? ''}
                        onChange={e => onUpdateColorRow(row.id, { group: e.target.value })}
                        className="k-field"
                        aria-label="Colour family tag"
                        title="The storefront colour filter tag this product gets"
                      >
                        <option value="">
                          {`auto${row.colorName || row.colorValue ? ` · ${colorGroup(row.colorName, row.colorValue) ?? '?'}` : ''}`}
                        </option>
                        {COLOR_GROUP_LIST.map(g => <option key={g} value={g}>{g}</option>)}
                      </select>
                    </label>

                    <span className="flex gap-2">
                      {skuCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onToggleSkuRow(row.id)}
                          className={`k-btn !min-h-[42px] ${isExpanded ? 'on' : ''}`}
                          aria-expanded={isExpanded}
                          aria-label={`${isExpanded ? 'Hide' : 'Show'} SKUs`}
                        >
                          {isExpanded
                            ? <><ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> SKUs</>
                            : <><ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> {skuCount} SKUs</>}
                        </button>
                      )}
                      {colorRows.length > 1 && (
                        <button type="button" onClick={() => onRemoveColorRow(row.id)} className="k-btn !min-h-[42px] !text-[var(--k-rust)]" aria-label="Remove color">
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  </div>

                  {/* SKU table (expanded) */}
                  {isExpanded && skuCount > 0 && (
                    <div className="mt-3 grid grid-cols-1 gap-1.5 border-t border-[var(--k-line-2)] pt-3 sm:grid-cols-2 lg:grid-cols-3">
                      {allSizes.map(size => {
                        const sku = finalSkus[size] ?? ''
                        const isEditing = editingSkuCell?.rowId === row.id && editingSkuCell?.size === size
                        return (
                          <div
                            key={size}
                            className="flex min-h-[44px] items-center gap-1.5 rounded-[12px] border px-2 py-1.5"
                            style={{
                              borderColor: isEditing ? 'var(--k-y-line)' : 'var(--k-line-2)',
                              background: isEditing ? 'var(--k-cream-3)' : 'var(--k-paper)',
                            }}
                          >
                            <span className="w-7 flex-shrink-0 text-center text-xs font-semibold text-[var(--k-brown)]">{size}</span>
                            {isEditing ? (
                              <input
                                autoFocus
                                type="text"
                                value={row.editedSkus[size] ?? sku}
                                onChange={e => onUpdateColorRow(row.id, { editedSkus: { ...row.editedSkus, [size]: e.target.value.toUpperCase() } })}
                                onBlur={() => onSetEditingSkuCell(null)}
                                onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') onSetEditingSkuCell(null) }}
                                className="min-w-0 flex-1 bg-transparent font-[family-name:var(--k-mono)] text-xs outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                style={{ color: 'var(--k-ink)' }}
                                aria-label={`SKU for size ${size}`}
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSetEditingSkuCell({ rowId: row.id, size })}
                                className="min-w-0 flex-1 break-all text-left font-[family-name:var(--k-mono)] text-xs transition hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                style={{ color: sku ? 'var(--k-ink)' : 'var(--k-mute)' }}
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
                              className="w-12 rounded bg-transparent text-right text-xs outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                              style={{ color: 'var(--k-ink-3)', fontVariantNumeric: 'tabular-nums' }}
                              aria-label={`Opening stock for size ${size}`}
                              title="Opening stock for this size"
                            />
                            <button
                              type="button"
                              onClick={() => onSetEditingSkuCell({ rowId: row.id, size })}
                              className="flex-shrink-0 opacity-40 transition hover:opacity-100"
                              aria-label={`Edit SKU for size ${size}`}
                              style={{ color: 'var(--k-mute)' }}
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-[10px]">
            <button type="button" onClick={onAddColorRow} className="k-btn">+ Add another colour</button>
            <button type="button" onClick={onLaunchSubmit} disabled={ncDuplicating} aria-busy={ncDuplicating} className="k-btn k-btn--y ml-auto max-sm:w-full">
              {ncDuplicating
                ? `Launching… (${ncDoneProducts}/${ncTotal})`
                : `Launch ${colorRows.length} colour${colorRows.length === 1 ? '' : 's'} × ${ncSelected.size} product${ncSelected.size === 1 ? '' : 's'}`}
            </button>
          </div>

          <AnimatePresence>
            {ncDuplicating && (
              <div className="mt-3">
                <ProgressPanel
                  pct={ncPct}
                  title={ncCurrentProduct || 'Starting…'}
                  detail={`${ncPhaseMsg || 'Preparing…'}${ncColorTotal > 1 ? `, color ${ncColorIndex}/${ncColorTotal}` : ''}, ${ncDoneProducts + 1}/${ncTotal}`}
                  badge={ncCurrentColor || undefined}
                  phaseLabels={phaseLabels}
                  currentPhase={ncPhase}
                />
              </div>
            )}
          </AnimatePresence>
        </Panel>
      )}
    </>
  )
}
