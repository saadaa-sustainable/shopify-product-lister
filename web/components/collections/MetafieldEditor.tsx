'use client'

import { editorForType, type EditorKind, type CollectionMetafieldDef } from '@/lib/collection-metafields'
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

const inputStyle = { background: 'var(--bg-white)', borderColor: 'var(--border)', color: 'var(--text)' }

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
  const groups = { media: [] as FieldState[], content: [] as FieldState[], linked: [] as FieldState[] }
  for (const f of fields) groups[groupOf(editorForType(f.def.type))].push(f)

  function renderField(f: FieldState) {
    const kind = editorForType(f.def.type)
    const fullKey = `${f.def.namespace}.${f.def.key}`
    return (
      <div
        key={fullKey}
        className={`rounded-xl border p-3.5 ${spanClass(kind)}`}
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <span className="text-sm font-semibold leading-tight" style={{ color: 'var(--text)' }}>{f.def.name}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--text2)' }}>
            {f.def.type.replace('_field', '').replace('list.', '[]')}
          </span>
        </div>

        {kind === 'text' && (
          <input value={f.value as string} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2" style={{ ...inputStyle, ['--tw-ring-color' as string]: 'var(--accent-soft)' }} />
        )}

        {kind === 'textarea' && (
          <textarea value={f.value as string} rows={3} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm resize-y focus:outline-none focus:ring-2" style={{ ...inputStyle, ['--tw-ring-color' as string]: 'var(--accent-soft)' }} />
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
          <textarea value={typeof f.value === 'string' ? f.value : JSON.stringify(f.value)} rows={2} onChange={e => onFieldChange(fullKey, e.target.value)} className="w-full px-3 py-2 rounded-lg border text-sm font-mono focus:outline-none focus:ring-2" style={{ ...inputStyle, ['--tw-ring-color' as string]: 'var(--accent-soft)' }} />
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
              <span className="text-[11px]" style={{ color: 'var(--text3)' }}>{s.hint}</span>
              <span className="ml-auto text-[11px] tabular-nums" style={{ color: 'var(--text3)' }}>{items.length}</span>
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
