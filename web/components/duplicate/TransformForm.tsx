'use client'

import { AnimatePresence } from 'framer-motion'
import { ProgressPanel } from './ProgressPanel'
import type { TransformSettings } from './types'

interface Props {
  transform: TransformSettings
  duplicating: boolean
  // progress
  pct: number
  currentProductName: string
  phaseMessage: string
  doneProducts: number
  duplicatingTotal: number
  currentPhase: number
  phaseLabels: string[]
  selectedCount: number
  onChange: (updates: Partial<TransformSettings>) => void
  onSubmit: () => void
}

const FIELDS: { label: string; key: keyof TransformSettings; placeholder: string }[] = [
  { label: 'Type suffix', key: 'productTypeSuffix', placeholder: 'price test' },
  { label: 'Add tag', key: 'tagSuffix', placeholder: 'price-test' },
  { label: 'URL suffix', key: 'urlSuffix', placeholder: '-2' },
  { label: 'New price (₹)', key: 'newPrice', placeholder: '999' },
]

/**
 * Duplicator transform settings. Pure presentation — `transform` value and all handlers
 * come from the page. The transform payload itself is sent to Shopify by the page's
 * runDuplicate(); nothing here mutates it beyond onChange.
 */
export function TransformForm({
  transform,
  duplicating,
  pct,
  currentProductName,
  phaseMessage,
  doneProducts,
  duplicatingTotal,
  currentPhase,
  phaseLabels,
  selectedCount,
  onChange,
  onSubmit,
}: Props) {
  const hasTab = !!transform.sheetTabName.trim()
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map(({ label, key, placeholder }) => (
          <label key={key} className="flex min-w-0 flex-col gap-[6px]">
            <span className="k-cap">{label}</span>
            <input type="text" value={transform[key]} onChange={e => onChange({ [key]: e.target.value })} placeholder={placeholder} className="k-field" />
          </label>
        ))}
        <label className="col-span-2 flex flex-col gap-[6px]">
          <span className="k-cap">Sheet tab name *</span>
          <input type="text" value={transform.sheetTabName} onChange={e => onChange({ sheetTabName: e.target.value })} placeholder="e.g. SDRST" className="k-field" aria-required />
        </label>
      </div>

      <div className="flex flex-col gap-1 rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-[14px] py-3 text-[12.5px] text-[var(--k-ink-3)]">
        <span className="font-extrabold text-[var(--k-ink)]">What happens</span>
        <span>{selectedCount} draft{selectedCount === 1 ? ' is' : 's are'} created. Compare-at becomes base price × 2. Original → new URLs go to the sheet tab.</span>
      </div>

      <button type="button" onClick={onSubmit} disabled={!hasTab || duplicating || !selectedCount} aria-busy={duplicating} className="k-btn k-btn--y w-full">
        {duplicating ? 'Duplicating…' : selectedCount ? `Duplicate ${selectedCount}` : 'Select products to duplicate'}
      </button>
      {!hasTab && selectedCount > 0 && <span className="text-[12px] text-[var(--k-mute)]">Add a sheet tab name to continue.</span>}

      <AnimatePresence>
        {duplicating && (
          <ProgressPanel
            pct={pct}
            title={currentProductName || 'Starting…'}
            detail={`${phaseMessage || 'Preparing…'}, product ${doneProducts + 1} of ${duplicatingTotal}`}
            phaseLabels={phaseLabels}
            currentPhase={currentPhase}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
