import { loadCredentials, logChange } from '@/lib/change-log'
import { SORT_SHEET_ID } from '@/lib/reco-score'
import { finishRun, jobState, saveJobState, startRun, type RunTrigger } from '@/lib/lister-db'
import type { ShopifyClient } from '@/lib/shopify-client'
import { applyPlan, buildPlan, JOB_KEY, sheetRows, type ApplyResult, type DropPlan } from '@/lib/stock-price-drop'

export const SHEET_TAB = 'Stock price drop (daily)'
export const sheetUrl = () => `https://docs.google.com/spreadsheets/d/${SORT_SHEET_ID}/edit`

export type Mode = 'preview' | 'auto'
export type LastApply = { at: string; by: string; ok: number; failed: number; results: ApplyResult[] }
export type DropState = { mode: Mode; plan?: DropPlan; lastApply?: LastApply; sheet?: string }

export async function readState(): Promise<DropState> {
  const s = (await jobState(JOB_KEY)) ?? {}
  return { mode: s.mode === 'auto' ? 'auto' : 'preview', plan: s.plan as DropPlan | undefined, lastApply: s.lastApply as LastApply | undefined, sheet: s.sheet as string | undefined }
}

async function saveState(s: DropState) {
  await saveJobState(JOB_KEY, s as unknown as Record<string, unknown>)
}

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
  return [cut.length ? `₹100 off (${cut.length}): ${cut.join('; ')}` : '', back.length ? `Back to full price (${back.length}): ${back.join('; ')}` : '']
    .filter(Boolean).join(' · ')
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
    await saveState({ ...state, plan, lastApply, sheet })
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
export async function runDaily(client: ShopifyClient, trigger: RunTrigger, opts: { previewOnly?: boolean } = {}) {
  const state = await readState()
  if (state.mode === 'auto' && !opts.previewOnly) {
    const { plan, results } = await applyNow(client, 'Stock price drop (daily job)', 'system', trigger)
    return { mode: state.mode, plan, applied: results.length }
  }
  const runId = await startRun(JOB_KEY, { trigger })
  try {
    const plan = await buildPlan(client)
    const sheet = await writeSheet(plan, state.mode)
    await saveState({ ...(await readState()), plan, sheet })
    await finishRun(runId, { status: 'ok', summary: { mode: 'preview', previewOnly: !!opts.previewOnly, styles: plan.styles, cut: plan.cut, restore: plan.restore, keep: plan.keep, flagged: plan.flagged, sheet } })
    return { mode: state.mode, plan, applied: 0 }
  } catch (e) {
    await finishRun(runId, { status: 'failed', error: e instanceof Error ? e.message : String(e) })
    throw e
  }
}

export async function setMode(mode: Mode) {
  // the jobs row only exists after a first run; register it so the mode can be saved before the first daily run
  if (!(await jobState(JOB_KEY))) await finishRun(await startRun(JOB_KEY, { trigger: 'manual' }), { status: 'ok', summary: { mode } })
  const state = await readState()
  await saveState({ ...state, mode })
}
