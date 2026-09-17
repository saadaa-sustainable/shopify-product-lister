import type { UploadRun } from '@/lib/upload-history'

export interface UploadStats {
  runs: number
  created: number
  failed: number
  /** Percentage of rows that did not come out clean, 0-100. */
  failureRate: number
  /** The metafield that failed most often, with its count. */
  worstMetafield: { key: string; count: number } | null
}

/** Headline numbers over the runs in a window (default: the last 7 days). */
export function statsFor(history: UploadRun[], windowDays = 7, now = Date.now()): UploadStats {
  const cutoff = now - windowDays * 864e5
  const runs = history.filter(r => new Date(r.ts).getTime() >= cutoff)
  const created = runs.reduce((n, r) => n + r.created, 0)
  const failed = runs.reduce((n, r) => n + r.failed, 0)
  const partial = runs.reduce((n, r) => n + r.partial, 0)
  const rows = runs.reduce((n, r) => n + r.rows, 0)

  const counts = new Map<string, number>()
  for (const r of runs) {
    for (const p of r.products) {
      for (const issue of p.issues ?? []) {
        // Issues read "custom.fabric: message" — the key before the colon is the useful part.
        const key = issue.split(':')[0]?.trim()
        if (key && key.includes('.')) counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
  }
  let worstMetafield: UploadStats['worstMetafield'] = null
  for (const [key, count] of counts) {
    if (!worstMetafield || count > worstMetafield.count) worstMetafield = { key, count }
  }

  return {
    runs: runs.length,
    created,
    failed,
    failureRate: rows ? Math.round(((failed + partial) / rows) * 100) : 0,
    worstMetafield,
  }
}

/** Runs sort pinned-first, then newest-first. */
export function ordered(history: UploadRun[]): UploadRun[] {
  return [...history].sort((a, b) =>
    Number(!!b.pinned) - Number(!!a.pinned) || new Date(b.ts).getTime() - new Date(a.ts).getTime())
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** One line per sheet row — what you paste into a message asking for a sheet to be fixed. */
export function runToCsv(run: UploadRun): string {
  const head = ['Sheet row', 'Product', 'Status', 'Handle', 'Family', 'Metafields', 'Channels', 'Category', 'Issues']
  const lines = run.products.map(p => [
    p.row, p.title, p.status, p.handle, p.family ?? '',
    p.metafieldsTotal ? `${p.metafieldsOk}/${p.metafieldsTotal}` : '',
    p.channels ?? '', p.category ?? '', (p.issues ?? []).join(' | '),
  ].map(csvCell).join(','))
  return [head.join(','), ...lines].join('\n')
}

export interface RunDiffEntry {
  title: string
  rowA?: number
  rowB?: number
  statusA?: string
  statusB?: string
  /** only-a = dropped since, only-b = new, changed = same product, different outcome. */
  kind: 'only-a' | 'only-b' | 'changed' | 'same'
}

/** Compares two runs by product name — the stable identity across two runs of one sheet. */
export function diffRuns(a: UploadRun, b: UploadRun): RunDiffEntry[] {
  const key = (t: string) => t.trim().toLowerCase()
  const byA = new Map(a.products.map(p => [key(p.title), p]))
  const byB = new Map(b.products.map(p => [key(p.title), p]))
  const out: RunDiffEntry[] = []

  for (const [k, pa] of byA) {
    const pb = byB.get(k)
    if (!pb) { out.push({ title: pa.title, rowA: pa.row, statusA: pa.status, kind: 'only-a' }); continue }
    out.push({
      title: pa.title, rowA: pa.row, rowB: pb.row, statusA: pa.status, statusB: pb.status,
      kind: pa.status === pb.status ? 'same' : 'changed',
    })
  }
  for (const [k, pb] of byB) {
    if (!byA.has(k)) out.push({ title: pb.title, rowB: pb.row, statusB: pb.status, kind: 'only-b' })
  }

  const rank = { 'changed': 0, 'only-b': 1, 'only-a': 2, 'same': 3 } as const
  return out.sort((x, y) => rank[x.kind] - rank[y.kind] || x.title.localeCompare(y.title))
}
