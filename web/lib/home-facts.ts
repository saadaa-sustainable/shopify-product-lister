import type { ProductMasterFamilyRow } from '@/lib/master-hub'
import type { UploadRun } from '@/lib/upload-history'
import type { LaunchRun } from '@/lib/color-launch-history'

/**
 * Home page numbers, derived from the reads the other pages already make
 * (Master Hub families, upload history, colour-launch history). Pure — the
 * page does the I/O and passes null for any read that failed, so a missing
 * source drops its numbers instead of showing a made-up one.
 */

const IST = 5.5 * 3600e3
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
const monthKey = (ms: number) => new Date(ms + IST).toISOString().slice(0, 7)

export interface Coverage { label: string; mapped: number; pct: number }

export interface HomeFacts {
  catalog: { codes: number; variants: number; colourways: number; missingTags: number; coverage: Coverage[] } | null
  uploads: { runs: number; last: UploadRun | null } | null
  launches: { runs: number; thisMonth: number; last: LaunchRun | null; drafts: number } | null
}

const newest = <T extends { ts: string }>(runs: T[]): T | null =>
  runs.reduce<T | null>((a, r) => (!a || new Date(r.ts) > new Date(a.ts) ? r : a), null)

export function homeFacts(
  families: ProductMasterFamilyRow[] | null,
  uploads: UploadRun[] | null,
  launches: LaunchRun[] | null,
  now = Date.now(),
): HomeFacts {
  let catalog: HomeFacts['catalog'] = null
  if (families) {
    // Same working set as the Master Hub's coverage numbers (Active + Draft, is_active).
    const working = families.filter(f => f.is_working)
    const variants = working.reduce((n, f) => n + f.working_variants, 0)
    const pct = (m: number) => (variants ? Math.round((m / variants) * 100) : 0)
    const sum = (k: 'working_sub_mapped' | 'working_fabric_mapped' | 'working_fit_mapped') => working.reduce((n, f) => n + f[k], 0)
    const coverage = ([['Sub category', 'working_sub_mapped'], ['Fabric', 'working_fabric_mapped'], ['Fit', 'working_fit_mapped']] as const)
      .map(([label, k]) => { const mapped = sum(k); return { label, mapped, pct: pct(mapped) } })
    catalog = {
      codes: working.length,
      variants,
      colourways: working.reduce((n, f) => n + f.colors, 0),
      missingTags: working.filter(f => !f.has_sub_category || !f.has_fabric || !f.has_fit).length,
      coverage,
    }
  }
  const month = monthKey(now)
  return {
    catalog,
    uploads: uploads && { runs: uploads.length, last: newest(uploads) },
    launches: launches && {
      runs: launches.length,
      thisMonth: launches.filter(r => monthKey(new Date(r.ts).getTime()) === month).length,
      last: newest(launches),
      drafts: launches.filter(r => r.created.length > 0 && !r.activatedAt && !r.undoneAt).length,
    },
  }
}

/** One-line live fact for a tool tile, or undefined when there is nothing real to say. */
export function toolFact(id: string, f: HomeFacts, now = Date.now()): string | undefined {
  if (id === 'dashboard' && f.uploads?.last) {
    const r = f.uploads.last
    return `Last: ${r.created} of ${r.rows} created, ${dayMonth(r.ts)}`
  }
  if (id === 'color-launch' && f.launches) {
    if (f.launches.thisMonth) {
      const month = new Date(now).toLocaleDateString('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' })
      return `${f.launches.thisMonth} launch${f.launches.thisMonth === 1 ? '' : 'es'} in ${month}`
    }
    const r = f.launches.last
    if (r) return `Last: ${r.family ?? r.colors.map(c => c.name).join(', ')} · ${dayMonth(r.ts)}`
  }
  if (id === 'product-master' && f.catalog) {
    return `${f.catalog.codes.toLocaleString('en-IN')} codes · ${f.catalog.missingTags} missing tags`
  }
  return undefined
}
