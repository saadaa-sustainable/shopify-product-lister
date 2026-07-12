'use client'

interface BulkActionBarProps {
  selectedCount: number
  onBulkDelete: () => void
}

export default function BulkActionBar({ selectedCount, onBulkDelete }: BulkActionBarProps) {
  return (
    <div
      className="px-2 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between border-b"
      style={{ borderColor: 'var(--border)', background: 'var(--accent-soft)' }}
    >
      <span className="text-xs font-medium tabular-nums" style={{ color: 'var(--text2)' }}>
        {selectedCount} selected
      </span>
      {selectedCount > 0 && (
        <button
          onClick={onBulkDelete}
          className="min-h-11 text-xs font-semibold px-3 rounded-lg transition hover:opacity-90 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          style={{ background: 'var(--destructive-surface)', color: 'var(--destructive-foreground)' }}
        >
          Delete <span className="tabular-nums">{selectedCount}</span>
        </button>
      )}
    </div>
  )
}
