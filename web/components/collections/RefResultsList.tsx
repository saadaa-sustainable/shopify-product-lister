'use client'

import { Spinner } from '@/components/ui'
import { Check, Plus } from 'lucide-react'

interface Option { id: string; label: string }

interface Props {
  loading: boolean
  options: Option[]
  selected: string[]
  onPick: (id: string) => void
}

// Presentational results list for RefPicker. Holds no state — options/selected/
// loading and the pick handler all live in the RefPicker orchestrator.
export default function RefResultsList({ loading, options, selected, onPick }: Props) {
  return (
    <div className="max-h-48 overflow-auto rounded-lg border" style={{ borderColor: 'var(--border)' }}>
      {loading && (
        <p className="flex items-center gap-2 px-3 py-2 text-xs" style={{ color: 'var(--text3)' }}>
          <Spinner size={14} /> Loading…
        </p>
      )}
      {!loading && options.length === 0 && (
        <p className="px-3 py-2 text-xs" style={{ color: 'var(--text3)' }}>No results.</p>
      )}
      {options.map(o => (
        <button
          key={o.id}
          type="button"
          onClick={() => onPick(o.id)}
          aria-pressed={selected.includes(o.id)}
          className="flex items-center gap-1.5 w-full text-left px-3 py-2 text-sm border-b last:border-b-0 transition-colors hover:opacity-80"
          style={{ color: 'var(--text)', borderColor: 'var(--border-soft)', background: selected.includes(o.id) ? 'var(--accent-soft)' : 'transparent' }}
        >
          {selected.includes(o.id) ? <Check className="w-4 h-4 shrink-0" aria-hidden="true" /> : <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />}{o.label}
        </button>
      ))}
    </div>
  )
}
