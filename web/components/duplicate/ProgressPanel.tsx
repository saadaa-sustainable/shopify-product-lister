'use client'

import { motion } from 'framer-motion'

interface Props {
  /** 0-100 */
  pct: number
  /** primary line (product / launch target name) */
  title: string
  /** secondary status line */
  detail: string
  /** optional inline badge text (e.g. current color name) */
  badge?: string
  /** ordered phase labels (excluding the leading empty entry) */
  phaseLabels: string[]
  /** 1-based current phase */
  currentPhase: number
}

/**
 * Shared async-progress panel for both duplicator + color-launch runs.
 * Animates transform/opacity only; exposes an aria-live region for screen readers.
 */
export function ProgressPanel({ pct, title, detail, badge, phaseLabels, currentPhase }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-xl border p-4 space-y-3"
      style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-primary)' }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{title}</p>
            {badge && (
              <span className="text-[10px] px-1.5 py-0.5 rounded font-medium flex-shrink-0" style={{ background: 'var(--accent-purple-bg)', color: 'var(--accent-purple)' }}>
                {badge}
              </span>
            )}
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>{detail}</p>
        </div>
        <p className="text-lg font-bold tabular-nums font-mono" style={{ color: 'var(--accent-purple)' }}>{pct}%</p>
      </div>

      <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-mid)' }}>
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: pct / 100 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="h-full w-full origin-left rounded-full"
          style={{ background: 'linear-gradient(90deg, var(--accent-purple), var(--reef-cyan))' }}
        />
      </div>

      <div className="flex items-center gap-2">
        {phaseLabels.map((label, i) => {
          const pn = i + 1
          const active = pn === currentPhase
          const done = pn < currentPhase
          return (
            <div key={pn} className="flex items-center gap-1.5 flex-1 min-w-0">
              <motion.div
                animate={{ scale: active ? 1.2 : 1 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="w-2 h-2 rounded-full flex-shrink-0 transition-colors duration-300"
                style={{ background: active ? 'var(--accent-purple)' : done ? 'var(--success-alt)' : 'var(--border-mid)', boxShadow: active ? '0 0 6px color-mix(in srgb, var(--accent-purple) 60%, transparent)' : 'none' }}
              />
              <span className="text-xs truncate" style={{ color: active ? 'var(--text-secondary)' : 'var(--text-tertiary)' }}>{label}</span>
            </div>
          )
        })}
      </div>

      {/* Screen-reader progress announcement */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {`${pct}% complete. ${detail}`}
      </p>
    </motion.div>
  )
}
