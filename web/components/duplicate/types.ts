// Shared types for the duplicate page + its decomposed views.
// These mirror the orchestrator (page.tsx); the page owns all state.

export type ViewMode = 'duplicator' | 'new-color'
export type FilterField = 'tag' | 'title' | 'status' | 'vendor' | 'product_type'
export type FilterOperator = 'contains_all' | 'contains_any' | 'equals' | 'not_contains'

export interface FilterRule {
  id: string
  field: FilterField
  operator: FilterOperator
  value: string
}

export interface Product {
  id: string
  gid: string
  title: string
  status: string
  vendor: string
  productType: string
  tags: string[]
  image: string | null
  variantCount: number
  handle: string
  price: string
  options: { name: string; values: string[] }[]
}

export interface TransformSettings {
  titleSuffix: string
  productTypeSuffix: string
  tagSuffix: string
  urlSuffix: string
  newPrice: string
  sheetTabName: string
}

export interface DuplicateBatch {
  tabName: string
  timestamp: string
  count: number
  originalPrice: string
  newPrice: string
}

export interface ColorRow {
  id: string
  colorName: string
  colorValue: string
  skuSuffix: string
  editedSkus: Record<string, string>
  /** Storefront colour-family tag. Empty → guessed from the name and rgb value. */
  group?: string
  /** Opening on-hand stock per size. Blank/missing sizes launch at 0. */
  stock?: Record<string, string>
  /** The rgb value came from the colour library, not from typing — a later name change may
   *  replace it, and the field is badged so it is clear where it came from. */
  valueAuto?: boolean
}

export const FIELDS: { value: FilterField; label: string }[] = [
  { value: 'tag', label: 'Tag' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'product_type', label: 'Product Type' },
]

export const OPERATORS: { value: FilterOperator; label: string }[] = [
  { value: 'contains_all', label: 'contains all of' },
  { value: 'contains_any', label: 'contains any of' },
  { value: 'equals', label: 'equals' },
  { value: 'not_contains', label: 'does not contain' },
]
