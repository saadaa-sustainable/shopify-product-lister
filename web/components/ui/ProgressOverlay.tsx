'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import AnimatedNumber from '@/components/ui/AnimatedNumber'
import { IconCheck, IconX, IconLoader } from '@/components/ui/icons'

export interface ProgressItem {
  id?: string
  label: string
  status: 'done' | 'error' | 'active'
}

interface Props {
  open: boolean
  title: string
  current: number
  total: number
  /** Live line under the bar, e.g. `Uploading SKU-1042`. */
  phase?: string
  /** Recent per-item results; last 5 are shown as a ticker. */
  items?: ProgressItem[]
  /** Date.now() at start → live elapsed + ETA readout. */
  startedAt?: number
  onCancel?: () => void
}

function fmtDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(s / 60)
  return m > 0 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`
}

/*
 * Unified progress UI for every batched Shopify write (spec §7.2).
 * Big tabular-mono %, spring bar with glow head, item ticker, ETA.
 */
export default function ProgressOverlay({
  open, title, current, total, phase, items, startedAt, onCancel,
}: Props) {
  const [mounted, setMounted] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    if (!open || !startedAt) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [open, startedAt])

  if (!mounted) return null

  const pct = total > 0 ? Math.min(1, current / total) : 0
  const ariaMax = Math.max(total, 1)
  const boundedCurrent = Math.min(Math.max(current, 0), ariaMax)
  const elapsed = startedAt ? now - startedAt : 0
  const eta = startedAt && current > 0 && current < total
    ? (elapsed / current) * (total - current)
    : null
  const sourceItems = items ?? []
  const recentStart = Math.max(0, sourceItems.length - 5)
  const recent = sourceItems.slice(-5).map((item, offset) => ({
    item,
    key: item.id ?? `${item.label}-${recentStart + offset}`,
  }))

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            zIndex: 'var(--z-overlay)' as unknown as number,
            background: 'rgba(6, 8, 12, 0.6)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
        >
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className="panel panel-hud w-full max-w-lg p-6 sm:p-8"
          >
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="microlabel mb-1.5">Shopify write in progress</p>
                <h2 className="font-display font-semibold text-lg leading-tight" style={{ color: 'var(--text-primary)' }}>
                  {title}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <span className="font-display text-4xl font-bold mono-num" style={{ color: 'var(--accent-text)' }}>
                  <AnimatedNumber value={pct * 100} format={v => `${Math.round(v)}%`} />
                </span>
              </div>
            </div>

            {/* Bar */}
            <div
              className="progress-track mt-5"
              role="progressbar"
              aria-label={title}
              aria-valuemin={0}
              aria-valuemax={ariaMax}
              aria-valuenow={boundedCurrent}
              aria-valuetext={`${Math.round(pct * 100)}%`}
            >
              <motion.div
                className="progress-fill w-full"
                style={{ transformOrigin: 'left' }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: pct }}
                transition={{ type: 'spring', stiffness: 120, damping: 24 }}
              />
            </div>

            {/* Counters */}
            <div className="flex items-center justify-between mt-3">
              <span className="mono-num text-xs" style={{ color: 'var(--text-secondary)' }}>
                <AnimatedNumber value={current} /> / {total}
              </span>
              <span className="mono-num text-xs" style={{ color: 'var(--text-tertiary)' }}>
                {startedAt && `elapsed ${fmtDuration(elapsed)}`}
                {eta !== null && ` · ~${fmtDuration(eta)} left`}
              </span>
            </div>

            {/* Live phase line */}
            {phase && (
              <p className="mono-num text-xs mt-4 truncate flex items-center gap-2" style={{ color: 'var(--text-mid)' }}>
                <span className="spin inline-flex" style={{ color: 'var(--accent-text)' }}>
                  <IconLoader size={12} />
                </span>
                {phase}
              </p>
            )}

            {/* Item ticker */}
            {recent.length > 0 && (
              <div
                className="mt-4 rounded-lg px-3 py-2 space-y-1 overflow-hidden"
                style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-soft)' }}
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {recent.map(({ item: it, key }) => (
                    <motion.div
                      key={key}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                      className="mono-num text-[11px] flex items-center gap-2 truncate"
                      style={{
                        color: it.status === 'error' ? 'var(--error-text)'
                          : it.status === 'done' ? 'var(--text-secondary)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {it.status === 'done' && <IconCheck size={11} />}
                      {it.status === 'error' && <IconX size={11} />}
                      {it.status === 'active' && (
                        <span className="spin inline-flex"><IconLoader size={11} /></span>
                      )}
                      <span className="truncate">{it.label}</span>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}

            {onCancel && (
              <div className="flex justify-end mt-5">
                <button className="btn-ghost text-sm" onClick={onCancel}>
                  Stop after current item
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
