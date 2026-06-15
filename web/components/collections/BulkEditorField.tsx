'use client'

import { Input, Textarea } from '@/components/ui'

interface Props {
  kind: 'text' | 'area'
  value: string
  widthClass: string
  onChange: (v: string) => void
  'aria-label'?: string
}

// Presentational editable cell for the BulkEditor table. Holds no state — the
// value, change tracking (edits) and onChange live in the BulkEditor orchestrator.
export default function BulkEditorField({ kind, value, widthClass, onChange, 'aria-label': ariaLabel }: Props) {
  if (kind === 'area') {
    return (
      <Textarea
        rows={2}
        value={value}
        onChange={e => onChange(e.target.value)}
        aria-label={ariaLabel}
        className={`min-h-[36px] px-2.5 py-1.5 text-sm ${widthClass}`}
        style={{ minHeight: undefined }}
      />
    )
  }
  return (
    <Input
      value={value}
      onChange={e => onChange(e.target.value)}
      aria-label={ariaLabel}
      className={`min-h-[36px] px-2.5 py-1.5 text-sm ${widthClass}`}
    />
  )
}
