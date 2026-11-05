'use client'

import { X, Check } from 'lucide-react'
import { Glyph, Panel, Status } from '@/components/kit'
import { ProductGrid } from './ProductGrid'
import { TransformForm } from './TransformForm'
import type { Product, TransformSettings, DuplicateBatch } from './types'

interface Props {
  products: Product[]
  selected: Set<string>
  error: string | null
  duplicateResult: { success: number; failed: number; sheetTab?: string; errors?: string[] } | null
  // transform form
  transform: TransformSettings
  duplicating: boolean
  dupePct: number
  currentProductName: string
  phaseMessage: string
  doneProducts: number
  duplicatingTotal: number
  currentPhase: number
  phaseLabels: string[]
  // batches
  batches: DuplicateBatch[]
  loadingBatches: boolean
  // handlers
  onToggleSelect: (gid: string) => void
  onToggleSelectAll: () => void
  onClearSelection: () => void
  onTransformChange: (updates: Partial<TransformSettings>) => void
  onConfigureSubmit: () => void
  onOpenBatch: (batch: DuplicateBatch) => void
}

/** Product-duplicator UI: results grid + sticky transform panel, batches, and a sticky
 *  selection bar. Pure presentation — page owns all state/fetches. */
export function DuplicatorView({
  products,
  selected,
  error,
  duplicateResult,
  transform,
  duplicating,
  dupePct,
  currentProductName,
  phaseMessage,
  doneProducts,
  duplicatingTotal,
  currentPhase,
  phaseLabels,
  batches,
  loadingBatches,
  onToggleSelect,
  onToggleSelectAll,
  onClearSelection,
  onTransformChange,
  onConfigureSubmit,
  onOpenBatch,
}: Props) {
  const allOn = selected.size === products.length && products.length > 0

  const batchPanel = (
    <Panel soft glyph="copy" title="Duplicate batches" sub="Each batch lists original → new URLs from its sheet tab. Open one to check it."
      actions={!loadingBatches && batches.length > 0 ? <span className="text-[12.5px] text-[var(--k-mute)]">{batches.length}</span> : undefined}>
      {loadingBatches ? (
        <Status tone="muted">Loading batches…</Status>
      ) : batches.length === 0 ? (
        <Status tone="muted">No batches yet</Status>
      ) : (
        <div className="grid grid-cols-2 gap-[10px] md:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {batches.map((b, i) => (
            <button key={i} type="button" onClick={() => onOpenBatch(b)} className="k-row k-hl flex-col !items-start !gap-1 text-left">
              <span className="flex items-center gap-2 text-[13.5px] font-semibold"><Glyph kind="sheet" size={18} /><span className="break-all">{b.tabName}</span></span>
              <span className="text-[12.5px] tabular-nums text-[var(--k-mute)]">{b.count} products</span>
              <span className="text-[12.5px] font-semibold tabular-nums text-[var(--k-brown)]">₹{b.originalPrice} → ₹{b.newPrice}</span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  )

  return (
    <>
      {error && (
        <div className="flex items-center gap-2 rounded-[14px] px-4 py-3 text-sm" role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <X className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {duplicateResult && (
        <div className="space-y-2">
          <div className="flex items-start gap-2 rounded-[14px] px-4 py-3 text-sm font-semibold tabular-nums" style={{ background: 'color-mix(in srgb, var(--k-green) 14%, var(--k-paper))', color: 'var(--k-green)' }}>
            <Check className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>
              Duplicated {duplicateResult.success} product(s) as draft.
              {duplicateResult.failed > 0 && ` ${duplicateResult.failed} failed.`}
              {duplicateResult.sheetTab && ` Logged to sheet tab: ${duplicateResult.sheetTab}`}
            </span>
          </div>
          {duplicateResult.errors && duplicateResult.errors.length > 0 && (
            <div className="space-y-1 rounded-[14px] px-4 py-3 text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
              <p className="font-medium">Errors:</p>
              <ul className="list-inside list-disc text-xs">
                {duplicateResult.errors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {products.length > 0 ? (
        <div className="flex flex-wrap items-start gap-[18px]">
          <section className="flex min-w-0 flex-col gap-3" style={{ flex: '999 1 520px' }} aria-label="Search results">
            <div className="flex flex-wrap items-center gap-[10px]">
              <span className="k-cap">{products.length} product{products.length === 1 ? '' : 's'}</span>
              <span className="h-px flex-1 bg-[var(--k-line-3)]" />
              <button type="button" onClick={onToggleSelectAll} aria-pressed={allOn} className="k-btn">
                {allOn ? 'Clear all' : 'Select all'}
              </button>
              <span className="text-[12.5px] font-semibold tabular-nums">{selected.size} selected</span>
            </div>
            <ProductGrid products={products} activeSelected={selected} onToggle={onToggleSelect} />
          </section>

          <aside className="min-w-0 lg:sticky lg:top-16" style={{ flex: '1 1 320px' }}>
            <Panel glyph="copy" title="Transform settings" sub="Apply only to the copies">
              <TransformForm
                transform={transform}
                duplicating={duplicating}
                pct={dupePct}
                currentProductName={currentProductName}
                phaseMessage={phaseMessage}
                doneProducts={doneProducts}
                duplicatingTotal={duplicatingTotal}
                currentPhase={currentPhase}
                phaseLabels={phaseLabels}
                selectedCount={selected.size}
                onChange={onTransformChange}
                onSubmit={onConfigureSubmit}
              />
            </Panel>
          </aside>
        </div>
      ) : null}

      {/* Below the results + settings (not inside the results column), so on phones the
          transform settings come straight after the grid. */}
      {batchPanel}

      {selected.size > 0 && (
        <div className="sticky bottom-4 z-10 mx-auto flex w-fit max-w-full items-center gap-3 rounded-[16px] border border-[var(--k-line-hover)] bg-[var(--k-paper)] py-2 pl-[18px] pr-2 shadow-[0_18px_36px_-18px_rgba(140,90,43,.55)]">
          <span className="whitespace-nowrap text-[14px] font-semibold">
            <span className="mr-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#161513] px-1.5 font-semibold text-[#F0C61E]">{selected.size}</span>
            selected
          </span>
          <button type="button" onClick={onClearSelection} className="k-btn !border-transparent">Clear</button>
          <button type="button" onClick={onConfigureSubmit} disabled={duplicating} className="k-btn k-btn--y">Duplicate {selected.size}</button>
        </div>
      )}
    </>
  )
}
