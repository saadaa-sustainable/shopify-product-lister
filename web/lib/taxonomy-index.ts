/**
 * Client-safe view of the shared master. Kept apart from product-taxonomy.ts so
 * importing it into a component never pulls the Supabase SDK — or the service
 * key path — into the browser bundle.
 */

export type IndexedKind = 'master_category' | 'sub_category' | 'fabric' | 'fit'

/** kind → active label → code. Retired values are absent by construction. */
export type TaxonomyIndex = Record<IndexedKind, Record<string, string>>

export interface TaxonomyValue {
  kind: string
  label: string
  code: string
  is_active: boolean
}

const INDEXED_KINDS: IndexedKind[] = ['master_category', 'sub_category', 'fabric', 'fit']

export function buildTaxonomyIndex(values: TaxonomyValue[]): TaxonomyIndex {
  const index = { master_category: {}, sub_category: {}, fabric: {}, fit: {} } as TaxonomyIndex
  for (const v of values) {
    if (!v.is_active) continue
    const kind = v.kind as IndexedKind
    if (!INDEXED_KINDS.includes(kind)) continue
    index[kind][v.label] = v.code
  }
  return index
}

let cache: Promise<TaxonomyIndex | null> | null = null

/**
 * Loads the master once per page load. Resolves to null when the master is
 * unreachable or unconfigured — callers then fall back to the built-in tables
 * rather than silently tagging nothing.
 */
export function loadTaxonomyIndex(): Promise<TaxonomyIndex | null> {
  if (!cache) {
    cache = fetch('/api/taxonomy')
      .then(res => (res.ok ? res.json() : null))
      .then(body => (body?.values ? buildTaxonomyIndex(body.values as TaxonomyValue[]) : null))
      .catch(() => null)
  }
  return cache
}
