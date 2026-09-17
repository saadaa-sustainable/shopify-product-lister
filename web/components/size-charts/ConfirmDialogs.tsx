'use client'

import { Trash2, AlertTriangle } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import type { PendingWrite, Busy } from './model'

/** Every Shopify write on this screen passes through here first. */
export function ConfirmWriteModal({ write, onCancel }: { write: PendingWrite; onCancel: () => void }) {
  return (
    <Modal open onClose={onCancel} title={write.title}>
      <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{write.detail}</p>
      {write.diff && write.diff.length > 0 && (
        <ul className="mt-3 max-h-48 space-y-0.5 overflow-y-auto rounded-lg border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-3 py-2 text-[12.5px] text-[var(--text-secondary)]">
          {write.diff.slice(0, 40).map((c, i) => <li key={i}>· {c}</li>)}
          {write.diff.length > 40 && <li className="text-[var(--text-tertiary)]">… and {write.diff.length - 40} more</li>}
        </ul>
      )}
      <p className="mt-3 flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
        <AlertTriangle className="h-4 w-4 text-[var(--warning-mid)]" /> This will write to Shopify — confirm?
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={() => { const run = write.run; onCancel(); void run() }}>Confirm</Button>
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </Modal>
  )
}

export function ConfirmDeleteModal({ count, busy, onConfirm, onCancel }: { count: number; busy: Busy; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal open onClose={onCancel} title={count > 1 ? `Delete ${count} charts?` : 'Delete this chart?'}>
      <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
        Removed from the theme file, and taken off every product using {count > 1 ? 'them' : 'it'} — those
        products show no size chart until another chart is applied.
      </p>
      <div className="mt-5 flex gap-2">
        <Button variant="danger" onClick={onConfirm} disabled={!!busy}>{busy === 'delete' ? <Spinner /> : <Trash2 className="h-4 w-4" />} Delete</Button>
        <Button variant="secondary" onClick={onCancel} disabled={!!busy}>Cancel</Button>
      </div>
    </Modal>
  )
}
