'use client'

import { useId } from 'react'
import { editorForType, type EditorKind, type CollectionMetafieldDef } from '@/lib/collection-metafields'
import { Input, Textarea } from '@/components/ui'
import ImageMetafield from './ImageMetafield'
import RefPicker from './RefPicker'

export interface FieldState {
  def: CollectionMetafieldDef
  value: string | string[]
}

interface Props {
  fields: FieldState[]
  previews: Record<string, string>
  refLabels?: Record<string, string>
  collectionTitle?: string
  onFieldChange: (key: string, value: string | string[]) => void
  onPreviews: (p: Record<string, string>) => void
}

// Uploaded image filenames per image metafield: "<Collection> <suffix>".
const IMAGE_NAME_SUFFIX: Record<string, string> = {
  'custom.collection_banner': 'desktop',
  'custom.collection_banner_mobile': 'mobile',
  'custom.specification_image': 'why you love this',
}

function groupOf(kind: EditorKind): 'media' | 'content' | 'linked' {
  if (kind === 'image' || kind === 'multi_image') return 'media'
  if (kind === 'text' || kind === 'textarea' || kind === 'raw') return 'content'
  return 'linked'
}

// Wide editors take the full row inside their group's 2-col grid.
function spanClass(kind: EditorKind): string {
  return kind === 'textarea' || kind === 'multi_image' || kind === 'raw' ? 'sm:col-span-2' : ''
}

export default function MetafieldEditor({ fields, previews, refLabels, collectionTitle, onFieldChange, onPreviews }: Props) {
  const instanceId = useId().replace(/:/g, '')
  const groups = { media: [] as FieldState[], content: [] as FieldState[], linked: [] as FieldState[] }
  for (const f of fields) groups[groupOf(editorForType(f.def.type))].push(f)

  function renderField(f: FieldState) {
    const kind = editorForType(f.def.type)
    const fullKey = `${f.def.namespace}.${f.def.key}`
    const controlId = `metafield-${instanceId}-${fullKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`
    const hasTextControl = kind === 'text' || kind === 'textarea' || kind === 'raw'
    return (
      <div
        key={fullKey}
        className={`rounded-xl border p-3.5 ${spanClass(kind)}`}
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <label htmlFor={hasTextControl ? controlId : undefined} className="text-sm font-semibold leading-tight" style={{ color: 'var(--text)' }}>{f.def.name}</label>
          <span className="text-xs font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>
            {f.def.type.replace('_field', '').replace('list.', '[]')}
          </span>
        </div>

        {kind === 'text' && (
          <Input id={controlId} value={f.value as string} onChange={e => onFieldChange(fullKey, e.target.value)} />
        )}

        {kind === 'textarea' && (
          <Textarea id={controlId} value={f.value as string} rows={3} onChange={e => onFieldChange(fullKey, e.target.value)} />
        )}

        {(kind === 'image' || kind === 'multi_image') && (
          <ImageMetafield
            multi={kind === 'multi_image'}
            value={f.value}
            previews={previews}
            filenameBase={collectionTitle && IMAGE_NAME_SUFFIX[fullKey] ? `${collectionTitle} ${IMAGE_NAME_SUFFIX[fullKey]}` : undefined}
            onChange={(v, p) => { onFieldChange(fullKey, v); onPreviews(p) }}
          />
        )}

        {(kind === 'page_ref' || kind === 'metaobject_ref' || kind === 'metaobject_ref_list' || kind === 'product_ref' || kind === 'product_ref_list') && (
          <RefPicker kind={kind} def={f.def} value={f.value} initialLabels={refLabels} onChange={v => onFieldChange(fullKey, v)} />
        )}

        {kind === 'raw' && (
          <Textarea id={controlId} value={typeof f.value === 'string' ? f.value : JSON.stringify(f.value)} rows={2} onChange={e => onFieldChange(fullKey, e.target.value)} className="font-mono" />
        )}
      </div>
    )
  }

  const sections: { key: keyof typeof groups; label: string; hint: string }[] = [
    { key: 'media', label: 'Media', hint: 'banners & feature images' },
    { key: 'content', label: 'Content', hint: 'text & policies' },
    { key: 'linked', label: 'Linked', hint: 'pages, products, metaobjects' },
  ]

  return (
    <div className="space-y-6">
      {sections.map(s => {
        const items = groups[s.key]
        if (!items.length) return null
        return (
          <section key={s.key}>
            <div className="flex items-baseline gap-2 mb-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text2)' }}>{s.label}</h4>
              <span className="text-xs" style={{ color: 'var(--text3)' }}>{s.hint}</span>
              <span className="ml-auto text-xs tabular-nums" style={{ color: 'var(--text3)' }}>{items.length}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map(renderField)}
            </div>
          </section>
        )
      })}
    </div>
  )
}
