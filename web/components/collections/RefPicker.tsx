'use client'

import type { EditorKind, CollectionMetafieldDef } from '@/lib/collection-metafields'

interface Props {
  kind: EditorKind
  def: CollectionMetafieldDef
  value: string | string[]
  onChange: (value: string | string[]) => void
}

export default function RefPicker({ value }: Props) {
  return (
    <div className="px-3 py-2 rounded-lg border text-xs" style={{ background: 'var(--surface2)', borderColor: 'var(--border)', color: 'var(--text3)' }}>
      Reference picker (Task 16). Current: {Array.isArray(value) ? value.join(', ') || '—' : value || '—'}
    </div>
  )
}
