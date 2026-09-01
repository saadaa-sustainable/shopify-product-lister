import type { CountKind, OverviewItem, TagOverviewGroup } from '@/lib/master-hub'

/** Client-side fetchers for the Master Hub overlays. */

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  const body = await res.json()
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
  return body as T
}

export async function fetchFamilyOverview(baseSku: string, includeArchived = false): Promise<OverviewItem[]> {
  const q = new URLSearchParams({ code: baseSku, ...(includeArchived ? { archived: '1' } : {}) })
  return (await getJson<{ items: OverviewItem[] }>(`/api/product-master/overview?${q}`)).items
}

export async function fetchTaxonomyOverview(field: CountKind, label: string): Promise<TagOverviewGroup[]> {
  const q = new URLSearchParams({ field, label })
  return (await getJson<{ groups: TagOverviewGroup[] }>(`/api/product-master/overview?${q}`)).groups
}

/** Variant SKU → live quantity; {} on any failure (callers keep the stored numbers). */
export async function fetchLiveInventory(code: string): Promise<Record<string, number>> {
  if (!/^[A-Z0-9]{3,10}$/.test(code.trim())) return {}
  try {
    const res = await fetch(`/api/product-master/live-inventory?code=${encodeURIComponent(code.trim())}`)
    const body = await res.json()
    return body?.success && body.skus ? (body.skus as Record<string, number>) : {}
  } catch {
    return {}
  }
}
