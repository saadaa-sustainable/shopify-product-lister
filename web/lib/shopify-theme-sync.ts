import type { ShopifyClient } from '@/lib/shopify-client'
import { readThemeFiles } from '@/lib/theme-file'
import {
  finishRun,
  jobEnabled,
  jobState,
  listerDbEnabled,
  recentThemeWrites,
  recordChange,
  saveJobState,
  saveSnapshot,
  sha256,
  startRun,
  type RecentThemeWriteRow,
  type RunTrigger,
} from '@/lib/lister-db'
import { loadCredentials } from '@/lib/change-log'
import { appendMasterChange, styleCodesOf } from '@/lib/master-change-log'
import { MASTER_CHANGELOG_TAB, masterChangelogSheetId, normaliseRows, type ChangelogEntry } from '@/lib/website-changelog'

/**
 * Monitors Shopify themes directly so edits made outside Product Lister (Shopify CLI pushes,
 * Theme Editor saves, Rollouts/staging theme creates/publishes, app theme writes) are recorded
 * automatically in both:
 *   1. Supabase `change_events` + `snapshots` (per-file audit + rollback copy)
 *   2. Google Sheet "Master Change Log 2.0" (one grouped A–U row per push burst, skipping bursts
 *      already logged manually in the sheet or produced by Product Lister itself).
 */
export const SHOPIFY_THEME_SYNC_JOB = 'shopify-theme-sync'

const TEXT_EXTS = new Set(['.liquid', '.js', '.css', '.json', '.scss', '.html'])
const MAX_BODY_FETCH = 30
const LISTER_DEDUPE_WINDOW_MS = 10 * 60_000
const SHEET_DEDUPE_WINDOW_MS = 45 * 60_000
const BURST_WINDOW_MS = 15 * 60_000
const IST_MS = 330 * 60_000
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
}

export interface ShopifyThemeSummary {
  id: string
  name: string
  role: string
  createdAt?: string
  updatedAt: string
}

export interface ShopifyThemeFileMeta {
  filename: string
  size: number
  createdAt?: string
  updatedAt: string
  checksumMd5: string | null
}

export interface ThemeSyncState {
  version: 1
  seededAt: string
  lastRunAt?: string
  mainThemeId: string
  mainThemeName: string
  themes: Record<string, { name: string; role: string; updatedAt: string; createdAt?: string }>
  files: Record<string, { updatedAt: string; size: number; checksumMd5: string | null }>
}

export interface ThemeLevelChange {
  kind: 'theme_created' | 'theme_published' | 'theme_renamed' | 'theme_deleted'
  themeId: string
  name: string
  previousName?: string
  role: string
  previousRole?: string
  occurredAt: string
}

export interface FileLevelChange {
  op: 'create' | 'write' | 'delete'
  filename: string
  themeId: string
  themeName: string
  occurredAt: string
  before: { size: number; checksumMd5: string | null; updatedAt: string } | null
  after: { size: number; checksumMd5: string | null; updatedAt: string } | null
}

export interface ThemeDiffResult {
  themeChanges: ThemeLevelChange[]
  fileChanges: FileLevelChange[]
  mainThemeSwitched: boolean
}

export interface InlineChangelogNote {
  author: string
  date: string | null
  text: string
}

export interface RecordedFileChange extends FileLevelChange {
  actorLabel: string
  summary: string
  note: string
  sha256: string | null
}

export interface ThemeSyncResult {
  ok: boolean
  skipped?: string
  seeded?: boolean
  mainThemeId?: string
  mainThemeName?: string
  themeChanges: number
  fileChangesDetected: number
  fileChangesRecorded: number
  skippedListerWrites: number
  snapshotsSaved: number
  sheetRowsAppended: number
  sheetRowsSkippedDuplicate: number
}

function extOf(filename: string): string {
  const dot = filename.lastIndexOf('.')
  return dot >= 0 ? filename.slice(dot).toLowerCase() : ''
}

export function isTextThemeFile(filename: string): boolean {
  return TEXT_EXTS.has(extOf(filename))
}

function parseCommentDate(str: string): string | null {
  let m = str.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = str.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b/i)
  if (m) {
    const mo = String(MONTHS[m[2].slice(0, 3).toLowerCase()]).padStart(2, '0')
    return `${m[3]}-${mo}-${String(m[1]).padStart(2, '0')}`
  }
  return null
}

/**
 * Extracts a top-of-file `CHANGE LOG BY <AUTHOR> <DATE>: ...` comment if its date matches
 * the file's Shopify `updatedAt` (UTC day, IST day, or previous day). Returns null when no
 * recent inline changelog matches so stale historical comments are not misattributed.
 */
export function extractInlineChangelog(content: string, updatedAtIso: string): InlineChangelogNote | null {
  if (!content) return null
  const ts = Date.parse(updatedAtIso)
  if (!Number.isFinite(ts)) return null
  const updUtc = new Date(ts).toISOString().slice(0, 10)
  const updIst = new Date(ts + IST_MS).toISOString().slice(0, 10)
  const prevUtc = new Date(ts - 86_400_000).toISOString().slice(0, 10)

  const lines = content.split(/\r?\n/).slice(0, 80)
  for (const line of lines) {
    const m = line.match(/CHANGE\s*LOG\s+BY\s+([A-Z][A-Za-z]+)\s+(.+)/i)
    if (!m) continue
    const rawAuthor = m[1].trim()
    const author = rawAuthor[0].toUpperCase() + rawAuthor.slice(1).toLowerCase()
    const rest = m[2].replace(/\{%-?\s*endcomment\s*-?%\}|\*\/|-->/g, '').trim()
    const date = parseCommentDate(rest)
    if (!date || (date !== updUtc && date !== updIst && date !== prevUtc)) continue
    const cleaned = rest
      .replace(/^(\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\s*(?:\([^)]*\))?\s*[:\-–—]?\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    return { author, date, text: cleaned.slice(0, 260) }
  }
  return null
}

/** Pure diff between the previous stored baseline and the latest Shopify theme + file inventory. */
export function diffThemeState(
  prev: ThemeSyncState,
  nextThemes: ShopifyThemeSummary[],
  nextMain: ShopifyThemeSummary,
  nextFiles: ShopifyThemeFileMeta[],
  nowIso = new Date().toISOString(),
): ThemeDiffResult {
  const themeChanges: ThemeLevelChange[] = []
  const nextThemeMap = new Map(nextThemes.map(t => [t.id, t]))

  for (const t of nextThemes) {
    const old = prev.themes[t.id]
    if (!old) {
      themeChanges.push({
        kind: 'theme_created',
        themeId: t.id,
        name: t.name,
        role: t.role,
        occurredAt: t.createdAt || t.updatedAt || nowIso,
      })
      if (t.role === 'MAIN' && prev.mainThemeId !== t.id) {
        themeChanges.push({
          kind: 'theme_published',
          themeId: t.id,
          name: t.name,
          role: t.role,
          previousRole: 'UNPUBLISHED',
          occurredAt: t.updatedAt || nowIso,
        })
      }
      continue
    }
    if (old.role !== 'MAIN' && t.role === 'MAIN') {
      themeChanges.push({
        kind: 'theme_published',
        themeId: t.id,
        name: t.name,
        role: t.role,
        previousRole: old.role,
        occurredAt: t.updatedAt || nowIso,
      })
    }
    if (old.name !== t.name) {
      themeChanges.push({
        kind: 'theme_renamed',
        themeId: t.id,
        name: t.name,
        previousName: old.name,
        role: t.role,
        occurredAt: t.updatedAt || nowIso,
      })
    }
  }

  for (const [id, old] of Object.entries(prev.themes)) {
    if (!nextThemeMap.has(id)) {
      themeChanges.push({
        kind: 'theme_deleted',
        themeId: id,
        name: old.name,
        role: old.role,
        occurredAt: nowIso,
      })
    }
  }

  // If a different theme became MAIN, log the publish event and reset the file baseline cleanly
  // rather than emitting hundreds of synthetic file diffs between two separate themes.
  if (prev.mainThemeId !== nextMain.id) {
    return { themeChanges, fileChanges: [], mainThemeSwitched: true }
  }

  const fileChanges: FileLevelChange[] = []
  const nextFileMap = new Map(nextFiles.map(f => [f.filename, f]))

  for (const f of nextFiles) {
    const old = prev.files[f.filename]
    if (!old) {
      fileChanges.push({
        op: 'create',
        filename: f.filename,
        themeId: nextMain.id,
        themeName: nextMain.name,
        occurredAt: f.updatedAt || nowIso,
        before: null,
        after: { size: f.size, checksumMd5: f.checksumMd5, updatedAt: f.updatedAt },
      })
      continue
    }
    const md5Changed = Boolean(f.checksumMd5 && old.checksumMd5 && f.checksumMd5 !== old.checksumMd5)
    const fallbackChanged = (!f.checksumMd5 || !old.checksumMd5) && (f.updatedAt !== old.updatedAt || f.size !== old.size)
    if (md5Changed || fallbackChanged) {
      fileChanges.push({
        op: 'write',
        filename: f.filename,
        themeId: nextMain.id,
        themeName: nextMain.name,
        occurredAt: f.updatedAt || nowIso,
        before: { size: old.size, checksumMd5: old.checksumMd5, updatedAt: old.updatedAt },
        after: { size: f.size, checksumMd5: f.checksumMd5, updatedAt: f.updatedAt },
      })
    }
  }

  for (const [filename, old] of Object.entries(prev.files)) {
    if (!nextFileMap.has(filename)) {
      fileChanges.push({
        op: 'delete',
        filename,
        themeId: nextMain.id,
        themeName: nextMain.name,
        occurredAt: nowIso,
        before: { size: old.size, checksumMd5: old.checksumMd5, updatedAt: old.updatedAt },
        after: null,
      })
    }
  }

  return { themeChanges, fileChanges, mainThemeSwitched: false }
}

function extractRecordedSha256(after: RecentThemeWriteRow['after']): string | null {
  if (!after || typeof after !== 'object' || Array.isArray(after)) return null
  const val = (after as { sha256?: unknown }).sha256
  return typeof val === 'string' && val.length > 0 ? val : null
}

function matchingListerWrites(change: FileLevelChange, recentWrites: RecentThemeWriteRow[]): RecentThemeWriteRow[] {
  if (change.op === 'delete') return []
  const changeTs = Date.parse(change.occurredAt)
  if (!Number.isFinite(changeTs)) return []

  const matches: RecentThemeWriteRow[] = []
  for (const w of recentWrites) {
    if (w.target_id !== change.filename) continue
    if (w.theme_id !== change.themeId) continue
    // Ignore rows produced by this monitor itself; only dedupe against Lister's own writes.
    if (/^Shopify\b|\(Shopify\)$/i.test(w.actor_label)) continue
    const wTs = Date.parse(w.occurred_at)
    if (!Number.isFinite(wTs) || Math.abs(wTs - changeTs) > LISTER_DEDUPE_WINDOW_MS) continue
    if (!extractRecordedSha256(w.after)) continue
    matches.push(w)
  }
  return matches
}

/**
 * True ONLY when Product Lister already recorded this exact theme, filename, and SHA-256 content
 * digest via writeThemeFile(). Never deduplicates on timestamp or byte-size alone so a distinct
 * edit made right after a Lister write is always audited and snapshotted.
 */
export function wasLoggedByLister(
  change: FileLevelChange,
  recentWrites: RecentThemeWriteRow[],
  bodySha256: string | null,
): boolean {
  if (!bodySha256) return false
  for (const w of matchingListerWrites(change, recentWrites)) {
    if (extractRecordedSha256(w.after) === bodySha256) return true
  }
  return false
}

export function inferPageAndType(files: string[]): { page: string; type: string } {
  const joined = files.join(' ').toLowerCase()
  if (/layout\/theme\.liquid|sections\/header\.liquid|sections\/footer\.liquid|mobile-app-nav/.test(joined)) {
    return { page: 'Sitewide (layout / header / nav)', type: 'ui_home' }
  }
  if (/cart-addsheet|sidecart|gokwik|cart\.json/.test(joined)) {
    return { page: 'Cart drawer (all pages)', type: 'ui_cart' }
  }
  if (/pdp|main-product|product-info|kiwi|size-popup|raho-pdp|similar-style|templates\/product/.test(joined)) {
    return { page: 'Product pages', type: 'ui_pdp' }
  }
  if (/dhv2-home|templates\/index|home/.test(joined)) {
    return { page: 'Home page', type: 'ui_home' }
  }
  if (/collection|shop-all|saw3|category-page|linen|diwali|goodbye|campaign|weekend|rank90/.test(joined)) {
    return { page: 'Collection pages', type: 'ui_collection' }
  }
  if (/raho|offer|discount|best-price|bundle/.test(joined)) {
    return { page: 'Offer / Pricing UI (sitewide)', type: 'discounts' }
  }
  return { page: 'Theme code', type: 'ui_home' }
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

function formatIstDayAndTime(iso: string): { day: string; time: string } {
  const ms = Date.parse(iso)
  const ist = new Date((Number.isFinite(ms) ? ms : Date.now()) + IST_MS)
  const day = ist.toISOString().slice(0, 10)
  const h = ist.getUTCHours()
  const time = `${h % 12 || 12}:${String(ist.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
  return { day, time }
}

function coveredSheetFiles(recentEntries: ChangelogEntry[], files: string[], atMs: number): Set<string> {
  const covered = new Set<string>()
  if (!files.length || !recentEntries.length) return covered
  const targetSet = new Set(files.map(f => f.toLowerCase()))
  const istDay = new Date(atMs + IST_MS).toISOString().slice(0, 10)

  for (const e of recentEntries) {
    const withinWindow = e.ts > 0 && Math.abs(e.ts - atMs) <= SHEET_DEDUPE_WINDOW_MS
    const sameDayNoTime = !e.time && e.day === istDay
    if (!withinWindow && !sameDayNoTime) continue
    const entryFiles = new Set([
      ...e.files.map(f => f.toLowerCase()),
      ...((`${e.description} ${e.page}`).toLowerCase().match(/(?:assets|sections|snippets|templates|layout|config|locales)\/[a-z0-9._-]+/g) ?? []),
    ])
    for (const f of targetSet) {
      if (entryFiles.has(f)) covered.add(f)
    }
  }
  return covered
}

/** True when recent rows in "Master Change Log 2.0" already cover every file in `files` around `atMs`. */
export function sheetAlreadyCovers(recentEntries: ChangelogEntry[], files: string[], atMs: number): boolean {
  if (!files.length || !recentEntries.length) return false
  const targetSet = new Set(files.map(f => f.toLowerCase()))
  const covered = coveredSheetFiles(recentEntries, files, atMs)
  for (const f of targetSet) {
    if (!covered.has(f)) return false
  }
  return true
}

/** Builds grouped 21-column (A–U) rows matching Master Change Log 2.0 spec for unlogged Shopify edits. */
export function buildMasterSheetRows(
  themeChanges: ThemeLevelChange[],
  fileChanges: RecordedFileChange[],
  mainThemeName: string,
  recentEntries: ChangelogEntry[] = [],
): { rows: string[][]; skippedDuplicates: number } {
  const rows: string[][] = []
  let skippedDuplicates = 0

  for (const tc of themeChanges) {
    const { day, time } = formatIstDayAndTime(tc.occurredAt)
    const label =
      tc.kind === 'theme_published'
        ? `Published theme "${tc.name}" live`
        : tc.kind === 'theme_created'
          ? `Created theme "${tc.name}" (${tc.role})`
          : tc.kind === 'theme_renamed'
            ? `Renamed theme "${tc.previousName}" → "${tc.name}"`
            : `Deleted theme "${tc.name}"`
    const isLive = tc.kind === 'theme_published' || tc.role === 'MAIN'
    rows.push([
      day, day, time, 'Theme library', 'Shopify Theme',
      `${label} — detected automatically via Shopify theme sync`,
      `Theme #${tc.themeId.split('/').pop()}`,
      'Shopify Auto-Sync',
      isLive ? 'Live' : 'Draft',
      isLive ? 'Production' : 'Staging',
      tc.previousName ? `Theme: ${tc.previousName}` : (tc.previousRole ? `Role: ${tc.previousRole}` : 'Previous theme state'),
      `${tc.name} (${tc.role})`,
      '',
      'ui_home',
      clip(label, 90),
      clip(`${label} on Shopify (detected automatically by Product Lister theme monitor).`, 500),
      tc.name,
      '',
      isLive ? 'Live' : 'Staging',
      'Shopify auto-sync',
      '',
    ])
  }

  // Group file changes by actor + 15-min burst window so one CLI/API push becomes one clean sheet row.
  const sorted = [...fileChanges].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  const bursts: RecordedFileChange[][] = []
  for (const fc of sorted) {
    const ts = Date.parse(fc.occurredAt)
    const last = bursts[bursts.length - 1]
    if (
      last &&
      last[0].actorLabel === fc.actorLabel &&
      Math.abs(ts - Date.parse(last[last.length - 1].occurredAt)) <= BURST_WINDOW_MS
    ) {
      last.push(fc)
    } else {
      bursts.push([fc])
    }
  }

  for (const burst of bursts) {
    const latest = burst[burst.length - 1]
    const atMs = Date.parse(latest.occurredAt)
    const allFilenames = [...new Set(burst.map(b => b.filename))]
    const covered = coveredSheetFiles(recentEntries, allFilenames, atMs)
    const uncoveredBurst = burst.filter(b => !covered.has(b.filename.toLowerCase()))
    if (!uncoveredBurst.length) {
      skippedDuplicates++
      continue
    }
    const latestUncovered = uncoveredBurst[uncoveredBurst.length - 1]
    const filenames = [...new Set(uncoveredBurst.map(b => b.filename))]
    const { day, time } = formatIstDayAndTime(latestUncovered.occurredAt)
    const { page, type } = inferPageAndType(filenames)
    const actor = latestUncovered.actorLabel.replace(/\s*\(Shopify\)$/, '')
    const notes = [...new Set(uncoveredBurst.map(b => b.note).filter(Boolean))]
    const counts = {
      created: uncoveredBurst.filter(b => b.op === 'create').length,
      updated: uncoveredBurst.filter(b => b.op === 'write').length,
      deleted: uncoveredBurst.filter(b => b.op === 'delete').length,
    }
    const actionBits = [
      counts.created ? `${counts.created} created` : '',
      counts.updated ? `${counts.updated} updated` : '',
      counts.deleted ? `${counts.deleted} deleted` : '',
    ].filter(Boolean).join(', ')
    const title = notes.length === 1
      ? clip(notes[0], 90)
      : clip(`Shopify theme update (${actionBits}): ${filenames.slice(0, 3).join(', ')}${filenames.length > 3 ? ` +${filenames.length - 3} more` : ''}`, 90)
    const detail = notes.length
      ? `${title} — ${notes.join(' | ')}`
      : `${title} — Direct Shopify update on "${mainThemeName}" detected automatically (${filenames.join(', ')})`
    const codes = styleCodesOf(`${detail} ${filenames.join(' ')}`)
    const beforeStr = uncoveredBurst
      .slice(0, 5)
      .map(b => `${b.filename}: ${b.before ? `${b.before.size} B` : 'new'}`)
      .join('; ')
    const afterStr = uncoveredBurst
      .slice(0, 5)
      .map(b => `${b.filename}: ${b.after ? `${b.after.size} B` : 'deleted'}`)
      .join('; ')

    rows.push([
      day, day, time, page, 'Theme code',
      clip(detail, 1200),
      filenames.join(', '),
      actor,
      'Live', 'Production',
      clip(beforeStr || 'Not recorded', 400),
      clip(afterStr || 'Updated', 400),
      '',
      type,
      title,
      clip(`${detail} (detected by Shopify theme auto-sync)`, 500),
      mainThemeName,
      codes.join(', '),
      'Live',
      'Shopify auto-sync',
      '',
    ])
  }

  return { rows, skippedDuplicates }
}

async function fetchAllThemesAndMainFiles(client: ShopifyClient): Promise<{
  themes: ShopifyThemeSummary[]
  mainTheme: ShopifyThemeSummary
  files: ShopifyThemeFileMeta[]
}> {
  const tData = await client.graphql<{
    themes: { nodes: { id: string; name: string; role: string; createdAt: string; updatedAt: string }[] }
  }>(`{ themes(first: 50) { nodes { id name role createdAt updatedAt } } }`)

  const themes = tData.themes.nodes
  const mainTheme = themes.find(t => t.role === 'MAIN')
  if (!mainTheme) throw new Error('No MAIN published theme found on Shopify')

  const files: ShopifyThemeFileMeta[] = []
  let cursor: string | null = null
  for (let page = 0; page < 20; page++) {
    const fData: {
      theme: {
        files: {
          pageInfo: { hasNextPage: boolean; endCursor: string | null }
          nodes: { filename: string; size: string | number; createdAt: string; updatedAt: string; checksumMd5: string | null }[]
        }
      } | null
    } = await client.graphql(
      `query($id: ID!, $after: String) {
        theme(id: $id) {
          files(first: 250, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes { filename size createdAt updatedAt checksumMd5 }
          }
        }
      }`,
      { id: mainTheme.id, after: cursor },
    )
    const conn = fData.theme?.files
    if (!conn) break
    for (const n of conn.nodes) {
      files.push({
        filename: n.filename,
        size: Number(n.size) || 0,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        checksumMd5: n.checksumMd5 ?? null,
      })
    }
    if (!conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) break
    cursor = conn.pageInfo.endCursor
  }

  return { themes, mainTheme, files }
}

async function loadRecentMasterSheetEntries(creds: Record<string, unknown>): Promise<ChangelogEntry[]> {
  try {
    const { google } = await import('googleapis')
    const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] })
    const sheets = google.sheets({ version: 'v4', auth })
    const tab = `'${MASTER_CHANGELOG_TAB}'`
    const res = await sheets.spreadsheets.values.get({ spreadsheetId: masterChangelogSheetId(), range: `${tab}!A1:U` })
    const values = res.data.values ?? []
    if (values.length <= 1) return []
    const tail = [values[0], ...values.slice(Math.max(1, values.length - 80))]
    return normaliseRows(tail)
  } catch (e) {
    console.error('[shopify-theme-sync] could not read Master Change Log 2.0 for dedupe:', e instanceof Error ? e.message : e)
    return []
  }
}

export function buildStateSnapshot(
  themes: ShopifyThemeSummary[],
  mainTheme: ShopifyThemeSummary,
  files: ShopifyThemeFileMeta[],
  seededAt: string,
  nowIso: string,
): ThemeSyncState {
  return {
    version: 1,
    seededAt,
    lastRunAt: nowIso,
    mainThemeId: mainTheme.id,
    mainThemeName: mainTheme.name,
    themes: Object.fromEntries(
      themes.map(t => [t.id, { name: t.name, role: t.role, updatedAt: t.updatedAt, createdAt: t.createdAt }]),
    ),
    files: Object.fromEntries(
      files.map(f => [f.filename, { updatedAt: f.updatedAt, size: f.size, checksumMd5: f.checksumMd5 }]),
    ),
  }
}

/**
 * Runs one incremental Shopify theme sync cycle.
 * Safe to invoke concurrently from both the 15-min Vercel cron and Shopify theme webhooks:
 * every Supabase row uses a deterministic unique `source_key`, and Google Sheet appends are
 * deduplicated against recent rows.
 */
export async function runShopifyThemeSync(
  client: ShopifyClient,
  opts: { trigger?: RunTrigger; source?: string; mirrorSheet?: boolean } = {},
): Promise<ThemeSyncResult> {
  const empty: ThemeSyncResult = {
    ok: true,
    themeChanges: 0,
    fileChangesDetected: 0,
    fileChangesRecorded: 0,
    skippedListerWrites: 0,
    snapshotsSaved: 0,
    sheetRowsAppended: 0,
    sheetRowsSkippedDuplicate: 0,
  }

  if (!listerDbEnabled()) return { ...empty, skipped: 'Lister database is not configured' }
  if (!await jobEnabled(SHOPIFY_THEME_SYNC_JOB)) return { ...empty, skipped: 'Job disabled in public.jobs' }

  const runId = await startRun(SHOPIFY_THEME_SYNC_JOB, { trigger: opts.trigger ?? 'cron' })
  const nowIso = new Date().toISOString()

  try {
    const [{ themes, mainTheme, files }, prevRaw] = await Promise.all([
      fetchAllThemesAndMainFiles(client),
      jobState(SHOPIFY_THEME_SYNC_JOB),
    ])

    const prev = prevRaw && (prevRaw as Partial<ThemeSyncState>).version === 1 && (prevRaw as Partial<ThemeSyncState>).files
      ? (prevRaw as unknown as ThemeSyncState)
      : null

    if (!prev) {
      const seeded = buildStateSnapshot(themes, mainTheme, files, nowIso, nowIso)
      await saveJobState(SHOPIFY_THEME_SYNC_JOB, seeded as unknown as Record<string, unknown>)
      const res: ThemeSyncResult = { ...empty, seeded: true, mainThemeId: mainTheme.id, mainThemeName: mainTheme.name }
      await finishRun(runId, { status: 'ok', summary: { ...res, source: opts.source ?? 'cron' } })
      return res
    }

    const diff = diffThemeState(prev, themes, mainTheme, files, nowIso)
    const lookbackIso = new Date(Date.now() - 24 * 60 * 60_000).toISOString()
    const recentWrites = diff.fileChanges.length ? await recentThemeWrites(lookbackIso, mainTheme.id) : []

    // Fetch bodies BEFORE Lister deduplication so we verify exact SHA-256 content digests.
    // Always fetch every file that matches a recent Lister write on this theme, plus up to
    // MAX_BODY_FETCH remaining changed text files for inline changelog parsing and snapshots.
    const listerCandidateNames: string[] = []
    const otherTextNames: string[] = []
    const seenFetch = new Set<string>()
    for (const fc of diff.fileChanges) {
      if (fc.op === 'delete' || seenFetch.has(fc.filename)) continue
      if (matchingListerWrites(fc, recentWrites).length > 0) {
        seenFetch.add(fc.filename)
        listerCandidateNames.push(fc.filename)
      }
    }
    for (const fc of diff.fileChanges) {
      if (fc.op === 'delete' || seenFetch.has(fc.filename) || !isTextThemeFile(fc.filename)) continue
      if (otherTextNames.length >= MAX_BODY_FETCH) break
      seenFetch.add(fc.filename)
      otherTextNames.push(fc.filename)
    }
    const toFetch = [...listerCandidateNames, ...otherTextNames]
    const bodies = toFetch.length ? await readThemeFiles(client, mainTheme.id, toFetch) : new Map<string, string>()

    let skippedListerWrites = 0
    const unloggedFileChanges: { change: FileLevelChange; body: string | null; bodySha256: string | null }[] = []
    for (const fc of diff.fileChanges) {
      const body = bodies.get(fc.filename) ?? null
      const bodySha256 = body !== null ? sha256(body) : null
      if (wasLoggedByLister(fc, recentWrites, bodySha256)) {
        skippedListerWrites++
      } else {
        unloggedFileChanges.push({ change: fc, body, bodySha256 })
      }
    }

    const recordedFiles: RecordedFileChange[] = []
    let snapshotsSaved = 0
    const shortThemeId = mainTheme.id.split('/').pop() ?? mainTheme.id

    // 1. Record theme-level events (create / publish / rename / delete)
    for (const tc of diff.themeChanges) {
      const shortId = tc.themeId.split('/').pop() ?? tc.themeId
      const op =
        tc.kind === 'theme_published' ? 'publish'
          : tc.kind === 'theme_created' ? 'create'
            : tc.kind === 'theme_deleted' ? 'delete'
              : 'update'
      const summary =
        tc.kind === 'theme_published' ? `Published theme "${tc.name}" live`
          : tc.kind === 'theme_created' ? `Created theme "${tc.name}" (${tc.role})`
            : tc.kind === 'theme_renamed' ? `Renamed theme "${tc.previousName}" → "${tc.name}"`
              : `Deleted theme "${tc.name}"`
      await recordChange({
        area: 'theme',
        action: tc.kind,
        op,
        target: { kind: 'theme', id: tc.themeId, label: tc.name },
        summary,
        before: tc.previousName || tc.previousRole ? { name: tc.previousName ?? tc.name, role: tc.previousRole ?? tc.role } : null,
        after: tc.kind === 'theme_deleted' ? null : { name: tc.name, role: tc.role },
        actor: { label: 'Shopify Auto-Sync' },
        runId,
        themeId: tc.themeId,
        occurredAt: tc.occurredAt,
        sourceKey: `shopify-theme-sync:theme:${shortId}:${tc.kind}:${tc.occurredAt}`,
      })
    }

    // 2. Record file-level events + save content snapshots into Supabase
    for (const { change: fc, body, bodySha256: bodyHash } of unloggedFileChanges) {
      const cl = body !== null ? extractInlineChangelog(body, fc.occurredAt) : null
      const actorLabel = cl ? `${cl.author} (Shopify)` : 'Shopify Direct'
      const verb = fc.op === 'create' ? 'Created' : fc.op === 'delete' ? 'Deleted' : 'Updated'
      const summary = cl?.text
        ? `${verb} ${fc.filename} — ${cl.text}`
        : `${verb} ${fc.filename} on ${fc.themeName}`
      const fingerprint = fc.after?.checksumMd5 || bodyHash || String(fc.after?.size ?? 'deleted')
      const sourceKey = `shopify-theme-sync:${shortThemeId}:${fc.filename}:${fc.occurredAt}:${fingerprint}`

      const changeId = await recordChange({
        area: 'theme',
        action: fc.op,
        op: fc.op,
        target: { kind: 'theme_file', id: fc.filename, label: fc.themeName },
        summary: clip(summary, 500),
        before: fc.before ? { bytes: fc.before.size, checksumMd5: fc.before.checksumMd5, updatedAt: fc.before.updatedAt } : null,
        after: fc.after
          ? { bytes: fc.after.size, checksumMd5: fc.after.checksumMd5, sha256: bodyHash, updatedAt: fc.after.updatedAt, source: opts.source ?? 'cron' }
          : null,
        actor: { label: actorLabel },
        runId,
        themeId: fc.themeId,
        occurredAt: fc.occurredAt,
        sourceKey,
      })

      // Only add to sheet + snapshots if recordChange actually inserted (null on source_key duplicate)
      if (changeId) {
        recordedFiles.push({
          ...fc,
          actorLabel,
          summary,
          note: cl?.text ?? '',
          sha256: bodyHash,
        })
        if (body !== null) {
          const snapId = await saveSnapshot({
            key: `theme:${fc.filename}`,
            content: body,
            themeId: fc.themeId,
            runId,
            changeId,
          })
          if (snapId) snapshotsSaved++
        }
      }
    }

    // 3. Mirror unlogged bursts to Google Sheet "Master Change Log 2.0" (deduplicated against manual entries)
    let sheetRowsAppended = 0
    let sheetRowsSkippedDuplicate = 0
    if (opts.mirrorSheet !== false && (diff.themeChanges.length || recordedFiles.length)) {
      const creds = await loadCredentials()
      if (creds) {
        const recentEntries = recordedFiles.length ? await loadRecentMasterSheetEntries(creds) : []
        const { rows, skippedDuplicates } = buildMasterSheetRows(diff.themeChanges, recordedFiles, mainTheme.name, recentEntries)
        sheetRowsSkippedDuplicate = skippedDuplicates
        for (const row of rows) {
          await appendMasterChange(creds, row)
          sheetRowsAppended++
        }
      }
    }

    // 4. Advance baseline state in public.jobs
    const nextState = buildStateSnapshot(themes, mainTheme, files, prev.seededAt, nowIso)
    await saveJobState(SHOPIFY_THEME_SYNC_JOB, nextState as unknown as Record<string, unknown>)

    const result: ThemeSyncResult = {
      ok: true,
      mainThemeId: mainTheme.id,
      mainThemeName: mainTheme.name,
      themeChanges: diff.themeChanges.length,
      fileChangesDetected: diff.fileChanges.length,
      fileChangesRecorded: recordedFiles.length,
      skippedListerWrites,
      snapshotsSaved,
      sheetRowsAppended,
      sheetRowsSkippedDuplicate,
    }
    await finishRun(runId, { status: 'ok', summary: { ...result, source: opts.source ?? 'cron' } })
    return result
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await finishRun(runId, { status: 'failed', error: msg })
    throw e
  }
}
