'use client'

import { editorForType, type CollectionMetafieldDef } from '@/lib/collection-metafields'
import ImageMetafield from './ImageMetafield'
import RefPicker from './RefPicker'

export interface FieldState {
  def: CollectionMetafieldDef
  value: string | string[]
}

interface Props {
  fields: FieldState[]
  previews: Record<string, string>
  onFieldChange: (key: string, value: string | string[]) => void
  onPreviews: (p: Record<string, string>) => void
}

const fieldStyle = { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }

export default function MetafieldEditor({ fields, previews, onFieldChange, onPreviews }: Props) {
  return (
    <div className="space-y-4">
      {fields.map(f => {
        const kind = editorForType(f.def.type)
        const fullKey = `${f.def.namespace}.${f.def.key}`
        return (
          <div key={fullKey}>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>
              {f.def.name} <span style={{ color: 'var(--text3)' }}>· {f.def.type}</span>
            </label>

            {kind === 'text' && (
              <input value={f.value as string} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" style={fieldStyle} />
            )}

            {kind === 'textarea' && (
              <textarea value={f.value as string} rows={3} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm" style={fieldStyle} />
            )}

            {(kind === 'image' || kind === 'multi_image') && (
              <ImageMetafield
                multi={kind === 'multi_image'}
                value={f.value}
                previews={previews}
                onChange={(v, p) => { onFieldChange(fullKey, v); onPreviews(p) }}
              />
            )}

            {(kind === 'page_ref' || kind === 'metaobject_ref' || kind === 'metaobject_ref_list' || kind === 'product_ref' || kind === 'product_ref_list') && (
              <RefPicker kind={kind} def={f.def} value={f.value} onChange={v => onFieldChange(fullKey, v)} />
            )}

            {kind === 'raw' && (
              <textarea value={typeof f.value === 'string' ? f.value : JSON.stringify(f.value)} rows={2} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm font-mono" style={fieldStyle} />
            )}
          </div>
        )
      })}
    </div>
  )
}
