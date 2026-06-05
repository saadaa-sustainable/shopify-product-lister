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
