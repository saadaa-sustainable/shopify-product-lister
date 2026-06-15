'use client'

import { Modal, Button } from '@/components/ui'

interface DeleteConfirmProps {
  open: boolean
  /** Number of images being deleted (1 for a single image, N for bulk). */
  count: number
  productTitle: string
  onCancel: () => void
  onConfirm: () => void
}

export default function DeleteConfirm({ open, count, productTitle, onCancel, onConfirm }: DeleteConfirmProps) {
  const plural = count !== 1
  return (
    <Modal open={open} onClose={onCancel} width={360}>
      <div className="flex flex-col items-center text-center">
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center mb-4"
          style={{ background: 'var(--error-bg)' }}
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="var(--error-text)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
            <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
          </svg>
        </div>
        <h3 className="font-bold text-base mb-1" style={{ color: 'var(--text)' }}>
          Delete {count > 1 ? <span className="tabular-nums">{count} </span> : ''}image{plural ? 's' : ''}?
        </h3>
        {productTitle && (
          <p className="text-xs mb-1 truncate max-w-full px-2" style={{ color: 'var(--text2)' }}>{productTitle}</p>
        )}
        <p className="text-xs mb-5" style={{ color: 'var(--text3)' }}>
          {plural ? 'Each has 10s undo window.' : '10s to undo after confirm.'}
        </p>
        <div className="flex gap-3 w-full">
          <Button variant="secondary" onClick={onCancel} className="flex-1">Cancel</Button>
          <Button
            onClick={onConfirm}
            className="flex-1 text-white"
            style={{ background: 'var(--error-text)', color: '#fff' }}
          >
            Delete{count > 1 ? <span className="tabular-nums"> {count}</span> : ''}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
