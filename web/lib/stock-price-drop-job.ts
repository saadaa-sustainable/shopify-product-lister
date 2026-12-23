import { after } from 'next/server'
import { loadCredentials, logChange } from '@/lib/change-log'
import { SORT_SHEET_ID } from '@/lib/reco-score'
import { finishRun, jobState, saveJobState, startRun, type RunTrigger } from '@/lib/lister-db'
import type { ShopifyClient } from '@/lib/shopify-client'
import { applyPlan, buildPlan, JOB_KEY, sheetRows, type ApplyResult, type DropPlan } from '@/lib/stock-price-drop'
import { saveReport } from '@/lib/stock-price-drop-report'

export const SHEET_TAB = 'Stock price drop (daily)'
export const sheetUrl = () => `https://docs.google.com/spreadsheets/d/${SORT_SHEET_ID}/edit`

export type Mode = 'preview' | 'auto'
export type LastApply = { at: string; by: string; ok: number; failed: number; results: ApplyResult[] }
/** End-to-end timeline (owner, 16 Dec 2026: "there should be history to track end to end timeline").
 *  plan = a list was built (counts only), apply = live prices changed (one row per colour), mode = preview/automatic switched. */
export type HistRow = { productId: string; code: string; title: string; handle?: string; action: ApplyResult['action']; from: number; to: number; ok: boolean; error?: string }
export type HistEvent =
  | { kind: 'plan'; at: string; by: string; styles: number; cut: number; restore: number; keep: number; flagged: number }
  | { kind: 'apply'; at: string; by: string; ok: number; failed: number; rows: HistRow[] }
  | { kind: 'mode'; at: string; by: string; mode: Mode }
export const HISTORY_CAP = 200
export type DropState = { mode: Mode; plan?: DropPlan; lastApply?: LastApply; sheet?: string; history: HistEvent[] }

const histRows = (results: ApplyResult[]): HistRow[] => results.map(r => ({ productId: r.productId, code: r.code, title: r.title, handle: r.handle, action: r.action, from: r.from, to: r.to, ok: r.ok, ...(r.error ? { error: r.error } : {}) }))
const planEvent = (plan: DropPlan, by: string): HistEvent => ({ kind: 'plan', at: plan.builtAt, by, styles: plan.styles, cut: plan.cut, restore: plan.restore, keep: plan.keep, flagged: plan.flagged })

/** States saved before the history existed get one: their plan and last apply become the first events. */
export function backfillHistory(plan?: DropPlan, lastApply?: LastApply): HistEvent[] {
  const h: HistEvent[] = []
  if (plan) h.push(planEvent(plan, 'Plan'))
  if (lastApply) h.push({ kind: 'apply', at: lastApply.at, by: lastApply.by, ok: lastApply.ok, failed: lastApply.failed, rows: histRows(lastApply.results) })
  return h.sort((a, b) => b.at.localeCompare(a.at))
}

/** Newest first, capped. */
export function withEvent(history: HistEvent[], e: HistEvent): HistEvent[] {
  return [e, ...history].slice(0, HISTORY_CAP)
}

export async function readState(): Promise<DropState> {
  const s = (await jobState(JOB_KEY)) ?? {}
  const plan = s.plan as DropPlan | undefined, lastApply = s.lastApply as LastApply | undefined
  const history = Array.isArray(s.history) ? s.history as HistEvent[] : backfillHistory(plan, lastApply)
  return { mode: s.mode === 'auto' ? 'auto' : 'preview', plan, lastApply, sheet: s.sheet as string | undefined, history }
}

async function saveState(s: DropState) {
  // the per-colour report (700+ rows) lives in its own table, not in jobs.state
  const plan = s.plan ? { ...s.plan, report: undefined } : s.plan
  await saveJobState(JOB_KEY, { ...s, plan } as unknown as Record<string, unknown>)
}

/** Saves the per-colour clearance report of a fresh plan (table stock_price_drop_colours). */
const storeReport = (plan: DropPlan) => (plan.report ? saveReport(plan.report, plan.builtAt) : Promise.resolve('no report'))

/** Rewrites the sheet tab with the plan (and apply status when given). Never throws. */
export async function writeSheet(plan: DropPlan, mode: Mode, applied?: ApplyResult[]): Promise<string> {
  try {
    const creds = await loadCredentials()
    if (!creds) return 'sheet skipped: no Google service account'
    const { google } = await import('googleapis')
    const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
    const sheets = google.sheets({ version: 'v4', auth })
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SORT_SHEET_ID, fields: 'sheets.properties' })
    if (!(meta.data.sheets ?? []).some(s => s.properties?.title === SHEET_TAB))
      await sheets.spreadsheets.batchUpdate({ spreadsheetId: SORT_SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title: SHEET_TAB, gridProperties: { frozenRowCount: 2 } } } }] } })
    await sheets.spreadsheets.values.clear({ spreadsheetId: SORT_SHEET_ID, range: `'${SHEET_TAB}'!A1:Z` })
    await sheets.spreadsheets.values.update({ spreadsheetId: SORT_SHEET_ID, range: `'${SHEET_TAB}'!A1`, valueInputOption: 'RAW', requestBody: { values: sheetRows(plan, mode, applied) } })
    return 'synced'
  } catch (e) {
    console.error('[stock-price-drop] sheet', e instanceof Error ? e.message : e)
    return 'sheet failed'
  }
}

function changeDetails(results: ApplyResult[]) {
  const name = (r: ApplyResult) => `${r.code} ${r.title.replace(/^(Women|Men|Unisex)\s+/i, '')} ₹${r.from}→₹${r.to}`
  const cut = results.filter(r => r.ok && r.action === 'cut').map(name)
  const back = results.filter(r => r.ok && r.action === 'restore').map(name)
  return [cut.length ? `Price cut (${cut.length}): ${cut.join('; ')}` : '', back.length ? `Back to full price (${back.length}): ${back.join('; ')}` : '']
    .filter(Boolean).join(' · ')
}

/** Home and Shop All cards paint from saved product files, so a new price would show there only after the 2 AM rebuild. Runs both
 *  rebuilds after the response, each in its own request with its own time limit (owner, 23 Dec 2026: "instead of waiting for 2 am …
 *  all the site show correct shopify pricing"). Never throws: the prices are already live. */
export async function refreshListingFiles(fetcher: typeof fetch = fetch): Promise<string[]> {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL, secret = process.env.CRON_SECRET
  if (!host || !secret) return []
  return Promise.all(['subpage-snapshots', 'dhv2-snapshot'].map(async path => {
    try {
      const r = await fetcher(`https://${host}/api/shopify/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-key': secret },
        body: JSON.stringify({ action: 'publish' }), signal: AbortSignal.timeout(180_000) })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return `${path}: ok`
    } catch (e) {
      console.error(`[stock-price-drop] ${path} not refreshed; the nightly job will`, e instanceof Error ? e.message : e)
      return `${path}: failed`
    }
  }))
}

/** Applies a FRESH plan (built now, never the stored one) and logs it. */
export async function applyNow(client: ShopifyClient, by: string, role: string, trigger: RunTrigger): Promise<{ plan: DropPlan; results: ApplyResult[] }> {
  const runId = await startRun(JOB_KEY, { trigger })
  const state = await readState()
  try {
    const plan = await buildPlan(client)
    const results = await applyPlan(client, plan)
    const ok = results.filter(r => r.ok).length, failed = results.length - ok
    const lastApply: LastApply = { at: new Date().toISOString(), by, ok, failed, results }
    const sheet = await writeSheet(plan, state.mode, results)
    await storeReport(plan)
    await saveState({ ...state, plan, lastApply, sheet, history: withEvent(state.history, { kind: 'apply', at: lastApply.at, by, ok, failed, rows: histRows(results) }) })
    if (ok) after(() => refreshListingFiles())
    if (ok) await logChange(by, role, 'Stock price drop applied', changeDetails(results), { db: { before: results.filter(r => r.ok).map(r => ({ code: r.code, title: r.title, price: r.from })), after: results.filter(r => r.ok).map(r => ({ code: r.code, title: r.title, price: r.to })) } })
    await finishRun(runId, { status: failed ? (ok ? 'partial' : 'failed') : 'ok', summary: { applied: ok, failed, sheet }, error: failed ? results.filter(r => !r.ok).map(r => `${r.title}: ${r.error}`).join('; ').slice(0, 900) : null })
    return { plan, results }
  } catch (e) {
    await finishRun(runId, { status: 'failed', error: e instanceof Error ? e.message : String(e) })
    throw e
  }
}

/** Daily cron / "Rebuild" button: builds today's plan, saves it, writes the sheet; applies only in automatic mode. */
/** previewOnly: build the list and never touch prices (the page's Rebuild, open to non-admins). */
export async function runDaily(client: ShopifyClient, trigger: RunTrigger, opts: { previewOnly?: boolean; by?: string } = {}) {
  const state = await readState()
  if (state.mode === 'auto' && !opts.previewOnly) {
    const { plan, results } = await applyNow(client, 'Stock price drop (daily job)', 'system', trigger)
    return { mode: state.mode, plan, applied: results.length }
  }
  const runId = await startRun(JOB_KEY, { trigger })
  try {
    const plan = await buildPlan(client)
    const sheet = await writeSheet(plan, state.mode)
    const report = await storeReport(plan)
    const now = await readState()
    await saveState({ ...now, plan, sheet, history: withEvent(now.history, planEvent(plan, opts.by || (trigger === 'cron' ? 'Daily job' : 'Rebuild'))) })
    await finishRun(runId, { status: 'ok', summary: { mode: 'preview', previewOnly: !!opts.previewOnly, styles: plan.styles, cut: plan.cut, restore: plan.restore, keep: plan.keep, flagged: plan.flagged, matched: plan.matched, sheet, report } })
    return { mode: state.mode, plan, applied: 0 }
  } catch (e) {
    await finishRun(runId, { status: 'failed', error: e instanceof Error ? e.message : String(e) })
    throw e
  }
}

export async function setMode(mode: Mode, by = 'admin') {
  // the jobs row only exists after a first run; register it so the mode can be saved before the first daily run
  if (!(await jobState(JOB_KEY))) await finishRun(await startRun(JOB_KEY, { trigger: 'manual' }), { status: 'ok', summary: { mode } })
  const state = await readState()
  await saveState({ ...state, mode, history: withEvent(state.history, { kind: 'mode', at: new Date().toISOString(), by, mode }) })
}
