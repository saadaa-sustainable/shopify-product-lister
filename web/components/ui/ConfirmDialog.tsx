'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { IconAlert, IconShield, IconLoader } from '@/components/ui/icons'

interface Props {
  open: boolean
  title: string
  message?: string
  /** Short facts shown as a checklist — counts, store name, batch size. */
  details?: string[]
  confirmLabel?: string
  cancelLabel?: string
  /** true → red confirm button (deletes / destructive). */
  danger?: boolean
  /** true → confirm button shows spinner, dialog can't be dismissed. */
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/*
 * Explicit confirmation gate for every Shopify mutation (spec §7.1).
 * Spring pop-in, backdrop blur, Escape/backdrop cancel, autofocus.
 */
export default function ConfirmDialog({
  open, title, message, details, confirmLabel = 'Confirm',
  cancelLabel = 'Cancel', danger = false, loading = false,
  onConfirm, onCancel,
}: Props) {
  const [mounted, setMounted] = useState(false)
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    if (!open) return
    confirmRef.current?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !loading) onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, loading, onCancel])

  if (!mounted) return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            zIndex: 'var(--z-modal)' as unknown as number,
            background: 'rgba(6, 8, 12, 0.55)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
          }}
          onClick={() => { if (!loading) onCancel() }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="panel panel-hud w-full max-w-md p-6"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: danger ? 'var(--error-bg)' : 'var(--accent-soft)',
                  color: danger ? 'var(--error-text)' : 'var(--accent-text)',
                }}
              >
                {danger ? <IconAlert size={20} /> : <IconShield size={20} />}
              </div>
              <div className="min-w-0">
                <p className="microlabel mb-1">{danger ? 'Destructive action' : 'Confirm write'}</p>
                <h2 className="font-display font-semibold text-lg leading-snug" style={{ color: 'var(--text-primary)' }}>
                  {title}
                </h2>
                {message && (
                  <p className="text-sm mt-2" style={{ color: 'var(--text-secondary)' }}>
                    {message}
                  </p>
                )}
              </div>
            </div>

            {details && details.length > 0 && (
              <ul
                className="mt-4 rounded-lg px-4 py-3 space-y-1.5"
                style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-soft)' }}
              >
                {details.map((d, i) => (
                  <li key={i} className="mono-num text-xs flex items-center gap-2" style={{ color: 'var(--text-mid)' }}>
                    <span
                      className="w-1 h-1 rounded-full shrink-0"
                      style={{ background: danger ? 'var(--error-mid)' : 'var(--accent)' }}
                    />
                    {d}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center justify-end gap-2 mt-6">
              <button className="btn-ghost text-sm" onClick={onCancel} disabled={loading}>
                {cancelLabel}
              </button>
              <button
                ref={confirmRef}
                className={`${danger ? 'btn-danger' : 'btn-primary'} text-sm flex items-center gap-2`}
                onClick={onConfirm}
                disabled={loading}
              >
                {loading && <span className="spin inline-flex"><IconLoader size={14} /></span>}
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
