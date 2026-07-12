'use client'

import { AlertTriangle } from 'lucide-react'

export type VariantRowReason = 'sku_and_title' | 'title_only'

interface VariantRowProps {
  /** Product title for this result row. */
  title: string
  /** The conflicting SKU (shown only for sku_and_title matches). */
  conflictingSku: string
  /** Why this row is flagged. */
  reason: VariantRowReason
}

/**
 * Presentation-only single product result row (a duplicate-conflict entry).
 * Receives row data + status as props; owns no state, effects, or fetches.
 */
export default function VariantRow({ title, conflictingSku, reason }: VariantRowProps) {
  return (
    <div className="text-xs flex items-center gap-2 flex-wrap" style={{ color: 'var(--text-secondary)' }}>
      <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--error-mid)' }} aria-hidden="true" />
      <span className="font-medium">{title}</span>
      {reason === 'sku_and_title' && conflictingSku ? (
        <>
          <span style={{ color: 'var(--text-tertiary)' }} aria-hidden="true">-</span>
          <span className="font-mono tabular-nums" style={{ color: 'var(--text-tertiary)' }}>{conflictingSku}</span>
        </>
      ) : (
        <span className="px-1.5 py-0.5 rounded" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>title match</span>
      )}
    </div>
  )
}
