// Pure query helpers for /api/shopify/search-products. Kept out of route.ts because
// Next.js route files may only export HTTP handlers and route config.

export type FilterField = 'tag' | 'title' | 'status' | 'vendor' | 'product_type'
export type FilterOperator = 'contains_all' | 'contains_any' | 'equals' | 'not_contains'

export interface FilterRule {
  field: FilterField
  operator: FilterOperator
  value: string
}

const FILTER_FIELDS = new Set<FilterField>(['tag', 'title', 'status', 'vendor', 'product_type'])
const FILTER_OPERATORS = new Set<FilterOperator>(['contains_all', 'contains_any', 'equals', 'not_contains'])

export function validateProductSearchFilters(filters: unknown): string | null {
  if (!Array.isArray(filters) || !filters.length) return 'No filters provided'
  if (filters.length > 10) return 'A maximum of 10 filters is allowed'
  for (const filter of filters) {
    if (!filter || typeof filter !== 'object') return 'Each filter must be an object'
    const { field, operator, value } = filter as Record<string, unknown>
    if (!FILTER_FIELDS.has(field as FilterField)) return 'Invalid filter field'
    if (!FILTER_OPERATORS.has(operator as FilterOperator)) return 'Invalid filter operator'
    if (typeof value !== 'string' || !value.trim()) return 'Every filter needs a value'
    if (value.length > 200) return 'Filter values must be 200 characters or fewer'
  }
  return null
}

function escapeSearchValue(value: string): string {
  return value.replace(/[\\:()"*]/g, '\\$&')
}

export function buildShopifyQuery(filters: FilterRule[], matchAny = false): string {
  const parts: string[] = []

  for (const f of filters) {
    const value = f.value.trim()
    const keywords = value.split(/\s+/).filter(Boolean).map(escapeSearchValue)
    if (!keywords.length) continue

    const fieldMap: Record<FilterField, string> = {
      tag: 'tag',
      title: 'title',
      status: 'status',
      vendor: 'vendor',
      product_type: 'product_type',
    }
    const field = fieldMap[f.field]

    switch (f.operator) {
      case 'contains_all':
        parts.push(keywords.length > 1
          ? `(${keywords.map(k => `${field}:*${k}*`).join(' AND ')})`
          : `${field}:*${keywords[0]}*`)
        break
      case 'contains_any':
        parts.push(`(${keywords.map(k => `${field}:*${k}*`).join(' OR ')})`)
        break
      case 'equals':
        parts.push(`${field}:"${escapeSearchValue(value)}"`)
        break
      case 'not_contains':
        parts.push(keywords.length > 1
          ? `(${keywords.map(k => `-${field}:*${k}*`).join(' AND ')})`
          : `-${field}:*${keywords[0]}*`)
        break
    }
  }

  const query = parts.join(matchAny ? ' OR ' : ' AND ')
  return matchAny && parts.length > 1 ? `(${query})` : query
}
