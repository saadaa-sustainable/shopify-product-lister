'use client'

import { motion } from 'framer-motion'
import { springSoft } from '@/lib/motion'

interface PublishProgressProps {
  /** Name of the product currently being published. */
  currentProduct: string
  /** Human-readable message for the active phase. */
  phaseMessage: string
  /** Number of rows fully completed so far. */
  doneRows: number
  /** Total number of rows being published. */
  total: number
  /** Overall completion percentage (0–100). */
  pct: number
  /** Index of the currently active phase. */
  currentPhase: number
  /** Phase labels (full list incl. the leading empty entry). */
  phaseLabels: string[]
}

/**
 * Presentation-only live publish progress indicator.
 * All values are received as props; this component owns no state, effects, or fetches.
 * Quiet Grove progress treatment with one semantic brand fill.
 */
export default function PublishProgress({
  currentProduct,
  phaseMessage,
  doneRows,
  total,
  pct,
  currentPhase,
  phaseLabels,
}: PublishProgressProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={springSoft}
      className="mt-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-muted)] p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {currentProduct}
          </p>
          <p
            className="text-xs mt-0.5 tabular-nums font-mono"
            style={{ color: 'var(--text-tertiary)' }}
            aria-live="polite"
          >
            {phaseMessage || 'Starting…'} &nbsp; Row {doneRows + 1} of {total}
          </p>
        </div>
        <p className="text-lg font-semibold tabular-nums font-mono text-brand-gradient">{pct}%</p>
      </div>

      <div
        className="h-2 rounded-full overflow-hidden"
        style={{ background: 'var(--bg-muted)' }}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Upload progress"
      >
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: pct / 100 }}
          transition={springSoft}
          className="h-full w-full origin-left rounded-full bg-[var(--brand-primary)]"
        />
      </div>

      <div className="flex items-center gap-2">
        {phaseLabels.slice(1, 5).map((label, i) => {
          const phaseN = i + 1
          const active = phaseN === currentPhase
          const done   = phaseN < currentPhase
          return (
            <div key={phaseN} className="flex items-center gap-1.5 flex-1 min-w-0">
              <motion.div
                animate={{ scale: active ? 1.2 : 1 }}
                transition={springSoft}
                className="w-2 h-2 rounded-full flex-shrink-0 transition-colors duration-150"
                style={{
                  background: active || done ? 'var(--brand-primary)' : 'var(--border-mid)',
                }}
                aria-hidden="true"
              />
              <span className="text-xs truncate" style={{ color: active ? 'var(--text-secondary)' : 'var(--text-tertiary)' }}>
                {label.replace('…', '')}
              </span>
            </div>
          )
        })}
      </div>
    </motion.div>
  )
}
