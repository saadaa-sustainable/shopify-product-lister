'use client'

import { AnimatePresence } from 'framer-motion'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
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
  { label: 'Type Suffix', key: 'productTypeSuffix', placeholder: 'price test' },
  { label: 'Add Tag', key: 'tagSuffix', placeholder: 'price-test' },
  { label: 'URL Suffix', key: 'urlSuffix', placeholder: '-2' },
  { label: 'New Price', key: 'newPrice', placeholder: '999' },
]

/**
 * Duplicator transform settings form. Pure presentation — `transform` value
 * and all handlers come from the page. The transform payload itself is sent to
 * Shopify by the page's runDuplicate(); nothing here mutates it beyond onChange.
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
    <div className="p-3 sm:p-4 rounded-xl border space-y-3 sm:space-y-4" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-soft)' }}>
      <div>
        <h3 className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Transform Settings</h3>
        <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>Applies to DUPLICATE only</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        {FIELDS.map(({ label, key, placeholder }) => (
          <div key={key}>
            <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text-secondary)' }}>{label}</label>
            <Input
              type="text"
              value={transform[key]}
              onChange={e => onChange({ [key]: e.target.value })}
              placeholder={placeholder}
              className="w-full text-xs sm:text-sm"
            />
          </div>
        ))}
        <div className="col-span-2">
          <label className="block text-[10px] sm:text-xs font-medium mb-0.5 sm:mb-1" style={{ color: 'var(--text-secondary)' }}>Sheet Tab Name *</label>
          <Input
            type="text"
            value={transform.sheetTabName}
            onChange={e => onChange({ sheetTabName: e.target.value })}
            placeholder="e.g. SDRST"
            className="w-full text-xs sm:text-sm"
            aria-required
          />
          <p className="text-xs mt-0.5 sm:mt-1" style={{ color: 'var(--text-tertiary)' }}>Required</p>
        </div>
      </div>

      <div className="flex justify-end pt-1 sm:pt-2">
        <Button
          variant="primary"
          size="md"
          onClick={onSubmit}
          loading={duplicating}
          disabled={!hasTab}
          className="w-full sm:w-auto"
        >
          {duplicating ? 'Duplicating…' : `Duplicate ${selectedCount}`}
        </Button>
      </div>

      <AnimatePresence>
        {duplicating && (
          <ProgressPanel
            pct={pct}
            title={currentProductName || 'Starting…'}
            detail={`${phaseMessage || 'Preparing…'} · Product ${doneProducts + 1} of ${duplicatingTotal}`}
            phaseLabels={phaseLabels}
            currentPhase={currentPhase}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
