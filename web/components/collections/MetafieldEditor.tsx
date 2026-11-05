'use client'

import { useId } from 'react'
import { editorForType, type EditorKind, type CollectionMetafieldDef } from '@/lib/collection-metafields'
import { Input, Textarea } from '@/components/ui'
import { Badge } from '@/components/ui/Badge'
import { Tooltip } from '@/components/ui/Tooltip'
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
  // namespace.key of fields that differ from the loaded values
  changedKeys?: Set<string>
  onFieldChange: (key: string, value: string | string[]) => void
  onPreviews: (p: Record<string, string>) => void
}

// Uploaded image filenames per image metafield: "<Collection> <suffix>".
const IMAGE_NAME_SUFFIX: Record<string, string> = {
  'custom.collection_banner': 'desktop',
  'custom.collection_banner_mobile': 'mobile',
  'custom.specification_image': 'why you love this',
}

// Banner fields render first, full width, at a wide empty-slot ratio (desktop 2fr | mobile 1fr).
const BANNER_ASPECT: Record<string, string> = {
  'custom.collection_banner': '43/10',
  'custom.collection_banner_mobile': '3/1',
}

function groupOf(kind: EditorKind, fullKey: string): 'banners' | 'media' | 'content' | 'linked' {
  if (BANNER_ASPECT[fullKey]) return 'banners'
  if (kind === 'image' || kind === 'multi_image') return 'media'
  if (kind === 'text' || kind === 'textarea' || kind === 'raw') return 'content'
  return 'linked'
}

export default function MetafieldEditor({ fields, previews, refLabels, collectionTitle, changedKeys, onFieldChange, onPreviews }: Props) {
  const instanceId = useId().replace(/:/g, '')
  const groups = { banners: [] as FieldState[], media: [] as FieldState[], content: [] as FieldState[], linked: [] as FieldState[] }
  for (const f of fields) groups[groupOf(editorForType(f.def.type), `${f.def.namespace}.${f.def.key}`)].push(f)
  // Desktop banner before mobile.
  groups.banners.sort((a, b) => a.def.key.length - b.def.key.length)

  function renderField(f: FieldState) {
    const kind = editorForType(f.def.type)
    const fullKey = `${f.def.namespace}.${f.def.key}`
    const controlId = `metafield-${instanceId}-${fullKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`
    const hasTextControl = kind === 'text' || kind === 'textarea' || kind === 'raw'
    return (
      <div
        key={fullKey}
        className="rounded-xl border p-3.5 min-w-0"
        style={{ background: 'var(--surface)', borderColor: changedKeys?.has(fullKey) ? 'var(--warning-text)' : 'var(--border)' }}
      >
        <div className="flex items-center gap-2 mb-2">
          <label htmlFor={hasTextControl ? controlId : undefined} className="text-sm font-semibold leading-tight" style={{ color: 'var(--text)' }}>{f.def.name}</label>
          <Tooltip label={`${fullKey} · ${f.def.type.replace('_field', '').replace('list.', '[]')}`}>
            <span tabIndex={0} aria-label={`Field key ${fullKey}`} className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-semibold cursor-help" style={{ background: 'var(--bg-muted)', color: 'var(--text3)' }}>i</span>
          </Tooltip>
          {changedKeys?.has(fullKey) && <span className="ml-auto"><Badge tone="warning">Unsaved</Badge></span>}
        </div>
        {f.def.description && <p className="text-xs -mt-1 mb-2 leading-snug" style={{ color: 'var(--text3)' }}>{f.def.description}</p>}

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
            aspect={BANNER_ASPECT[fullKey]}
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

  function renderSection(key: keyof typeof groups, label: string, hint: string, gridClass = 'grid gap-3') {
    const items = groups[key]
    if (!items.length) return null
    return (
      <section>
        <div className="flex items-baseline gap-2 mb-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text2)' }}>{label}</h4>
          <span className="text-xs" style={{ color: 'var(--text3)' }}>{hint}</span>
          <span className="ml-auto text-xs tabular-nums" style={{ color: 'var(--text3)' }}>{items.length}</span>
        </div>
        <div className={gridClass}>{items.map(renderField)}</div>
      </section>
    )
  }

  return (
    <div className="space-y-6">
      {renderSection('banners', 'Banners', 'desktop & mobile', 'grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}
      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <div className="space-y-6 min-w-0">
          {renderSection('media', 'Images', 'feature images')}
          {renderSection('content', 'Content', 'text & policies')}
        </div>
        <div className="space-y-6 min-w-0">
          {renderSection('linked', 'Linked', 'pages, products, metaobjects')}
        </div>
      </div>
    </div>
  )
}
