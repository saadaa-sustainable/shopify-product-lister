'use client'

import { Modal, Button } from '@/components/ui'

interface RenameDialogProps {
  open: boolean
  sku: string
  count: number
  title: string
  onCancel: () => void
  onConfirm: () => void
}

export default function RenameDialog({ open, sku, count, title, onCancel, onConfirm }: RenameDialogProps) {
  return (
    <Modal open={open} onClose={onCancel} width={360}>
      <div className="flex flex-col items-center text-center">
        <h3 className="font-bold text-base mb-1" style={{ color: 'var(--text)' }}>
          Rename <span className="tabular-nums">{count}</span> image{count !== 1 ? 's' : ''}?
        </h3>
        {title && (
          <p className="text-xs mb-1 truncate max-w-full px-2" style={{ color: 'var(--text2)' }}>{title}</p>
        )}
        <p className="text-xs mb-5" style={{ color: 'var(--text3)' }}>
          Renames to{' '}
          <span className="font-semibold" style={{ color: 'var(--text2)' }}>
            {sku}_1 … {sku}_<span className="tabular-nums">{count}</span>
          </span>{' '}
          in their current order. Writes to Shopify.
        </p>
        <div className="flex gap-3 w-full">
          <Button variant="secondary" onClick={onCancel} className="flex-1">Cancel</Button>
          <Button onClick={onConfirm} className="flex-1" style={{ background: 'var(--reef-cyan)', color: 'var(--primary-foreground)' }}>Rename</Button>
        </div>
      </div>
    </Modal>
  )
}
