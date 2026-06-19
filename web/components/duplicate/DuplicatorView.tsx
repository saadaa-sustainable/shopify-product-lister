'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X, Check, FileText } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Tag } from '@/components/ui/Tag'
import { EmptyState } from '@/components/ui/EmptyState'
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
  showTransform: boolean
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
  onToggleShowTransform: () => void
  onTransformChange: (updates: Partial<TransformSettings>) => void
  onConfigureSubmit: () => void
  onOpenBatch: (batch: DuplicateBatch) => void
}

/** Product-duplicator mode UI. Pure presentation — page owns all state/fetches. */
export function DuplicatorView({
  products,
  selected,
  error,
  duplicateResult,
  transform,
  showTransform,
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
  onToggleShowTransform,
  onTransformChange,
  onConfigureSubmit,
  onOpenBatch,
}: Props) {
  return (
    <>
      {error && (
        <div className="px-4 py-3 rounded-lg text-sm flex items-center gap-2" role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <X className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {duplicateResult && (
        <div className="space-y-2">
          <div className="px-4 py-3 rounded-lg text-sm flex items-start gap-2" style={{ background: 'var(--success-bg)', color: 'var(--success-text)', fontVariantNumeric: 'tabular-nums' }}>
            <Check className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Duplicated {duplicateResult.success} product(s) as draft.
              {duplicateResult.failed > 0 && ` ${duplicateResult.failed} failed.`}
              {duplicateResult.sheetTab && ` Logged to sheet tab: ${duplicateResult.sheetTab}`}
            </span>
          </div>
          {duplicateResult.errors && duplicateResult.errors.length > 0 && (
            <div className="px-4 py-3 rounded-lg text-sm space-y-1" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
              <p className="font-medium">Errors:</p>
              <ul className="list-disc list-inside text-xs">
                {duplicateResult.errors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 items-start">
      {products.length > 0 && (
        <div className="lg:col-span-2 solid-card p-4 sm:p-5 transition-transform duration-200 hover:-translate-y-0.5">
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={selected.size === products.length && products.length > 0}
                  onChange={onToggleSelectAll}
                  aria-label="Select all products"
                />
                <span className="text-sm font-medium" style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                  {products.length} product(s){selected.size > 0 && ` · ${selected.size} selected`}
                </span>
              </div>
              <Button
                variant={selected.size ? 'primary' : 'secondary'}
                size="md"
                onClick={onToggleShowTransform}
                disabled={!selected.size}
              >
                {showTransform ? 'Hide Settings' : `Configure Duplicate (${selected.size})`}
              </Button>
            </div>

            <AnimatePresence initial={false}>
              {showTransform && selected.size > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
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
                </motion.div>
              )}
            </AnimatePresence>

            <ProductGrid products={products} activeSelected={selected} onToggle={onToggleSelect} />
          </div>
        </div>
      )}

      {/* Batches (side tile) */}
      <div className={`solid-card p-4 sm:p-5 transition-transform duration-200 hover:-translate-y-0.5 ${products.length > 0 ? 'lg:col-span-1' : 'lg:col-span-3'}`}>
        <h2 className="font-semibold text-xs sm:text-base mb-0.5" style={{ color: 'var(--text-primary)' }}>Duplicate Batches</h2>
        <p className="text-[10px] sm:text-xs mb-3" style={{ color: 'var(--text-tertiary)' }}>Click to view sheet content</p>
        {loadingBatches ? (
          <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>Loading…</p>
        ) : batches.length === 0 ? (
          <EmptyState title="No duplicate batches yet" hint="Duplicated batches will appear here once you run a duplicate." />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-1 gap-2 sm:gap-3">
            {batches.map((b, i) => (
              <button
                key={i}
                onClick={() => onOpenBatch(b)}
                className="text-left p-2 sm:p-3 rounded-xl border cursor-pointer transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
                style={{ borderColor: 'var(--border-soft)', background: 'var(--bg-white)' }}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <FileText className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{b.tabName}</p>
                </div>
                <p className="text-xs sm:text-sm" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>{b.count} products</p>
                <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--accent-yellow)', fontVariantNumeric: 'tabular-nums' }}>₹{b.originalPrice} → ₹{b.newPrice}</p>
              </button>
            ))}
          </div>
        )}
      </div>
      </div>
    </>
  )
}
