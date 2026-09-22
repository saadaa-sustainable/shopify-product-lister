export type EditorKind =
  | 'text'
  | 'textarea'
  | 'image'
  | 'multi_image'
  | 'page_ref'
  | 'metaobject_ref'
  | 'metaobject_ref_list'
  | 'product_ref'
  | 'product_ref_list'
  | 'raw'

export interface CollectionMetafieldDef {
  id: string
  name: string
  namespace: string
  key: string
  type: string // GraphQL type.name, e.g. "single_line_text_field"
  description?: string
  metaobjectDefinitionId?: string | null
}

const EDITOR_MAP: Record<string, EditorKind> = {
  single_line_text_field: 'text',
  multi_line_text_field: 'textarea',
  file_reference: 'image',
  'list.file_reference': 'multi_image',
  page_reference: 'page_ref',
  metaobject_reference: 'metaobject_ref',
  'list.metaobject_reference': 'metaobject_ref_list',
  product_reference: 'product_ref',
  'list.product_reference': 'product_ref_list',
}

const LIST_EDITORS: EditorKind[] = [
  'multi_image',
  'metaobject_ref_list',
  'product_ref_list',
]

export function editorForType(type: string): EditorKind {
  return EDITOR_MAP[type] ?? 'raw'
}

export function isImageEditor(kind: EditorKind): boolean {
  return kind === 'image' || kind === 'multi_image'
}

// Only these collection metafields are editable in the tool, in this order.
export const EDITABLE_COLLECTION_METAFIELD_KEYS = [
  'custom.collection_banner',          // banner desktop
  'custom.collection_banner_mobile',   // banner mobile
  'custom.specification_image',        // why you will love this
  'custom.faq2',                       // FAQ (metaobject)
]

// Filter + order metafield definitions down to the editable set.
export function filterEditableDefs<T extends { namespace: string; key: string }>(defs: T[]): T[] {
  const order = new Map(EDITABLE_COLLECTION_METAFIELD_KEYS.map((k, i) => [k, i]))
  return defs
    .filter(d => order.has(`${d.namespace}.${d.key}`))
    .sort((a, b) => order.get(`${a.namespace}.${a.key}`)! - order.get(`${b.namespace}.${b.key}`)!)
}

export function isListEditor(kind: EditorKind): boolean {
  return LIST_EDITORS.includes(kind)
}

function isListType(type: string): boolean {
  return type.startsWith('list.')
}

// value -> string for metafieldsSet
export function serializeMetafieldValue(type: string, value: unknown): string {
  if (isListType(type)) {
    if (typeof value === 'string') return value // already JSON
    return JSON.stringify(Array.isArray(value) ? value : [])
  }
  return value == null ? '' : String(value)
}

// stored raw string -> editor-friendly value
export function parseMetafieldValue(type: string, raw: string | null): unknown {
  if (isListType(type)) {
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return raw ?? ''
}

/**
 * File name for an image uploaded into a collection metafield, e.g.
 * "Airy Linen Collection desktop 20260922-1819.webp" (multi-image fields add a 1-based index before the stamp).
 * The timestamp makes every upload a NEW Shopify file, so the metafield value changes and Save is what puts it
 * live; a fixed name let the upload overwrite the live file in place. Falls back to the picked file's own name.
 */
export function metafieldFileName(opts: { base?: string; originalName: string; multi: boolean; index: number; now?: Date }): string {
  const d = opts.now ?? new Date()
  const p2 = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`
  const root = opts.base
    ? (opts.multi ? `${opts.base} ${opts.index + 1}` : opts.base)
    : opts.originalName.replace(/\.[^.]+$/, '')
  const safe = root.replace(/[^\w\s-]/g, '').replace(/\s+/g, ' ').trim() || 'image'
  return `${safe} ${stamp}.webp`
}
