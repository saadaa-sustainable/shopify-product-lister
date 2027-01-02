import { loadCredentials } from '@/lib/change-log'
import { SORT_SHEET_ID } from '@/lib/reco-score'
import { istTimestamp, runSummary, SWATCH_SHEET, SWATCH_SHEET_GID, type SwatchEvent, type SwatchRun } from '@/lib/swatch-timeline'

export const SWATCH_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SORT_SHEET_ID}/edit#gid=${SWATCH_SHEET_GID}`

const tab = `'${SWATCH_SHEET}'`
const header = ['Event ID', 'Run ID', 'Time (IST)', 'Mode', 'Stage', 'Family / style', 'Pages',
  'Previous order', 'New order', 'Stock detail', 'Result', 'Product page']
const displayStage: Record<SwatchEvent['status'], string> = {
  planned: 'Planned', preview: 'Preview', verified: 'Verified', skipped: 'Skipped',
  failed: 'Failed', conflict: 'Conflict', uncertain: 'Verification pending',
}

export function swatchSheetRows(run: SwatchRun, events: SwatchEvent[]): Array<Array<string | number>> {
  const summary = runSummary(run)
  const mode = summary.mode === 'live' ? 'Live' : 'Preview'
  const row = (key: string, at: string, stage: string, status: string, pages: number) =>
    [`${run.id}:${key}`, run.id, istTimestamp(new Date(at)), mode, stage, '', pages, '', '', '', status, '']
  const rows = [row('started', run.started_at, 'Run started',
    summary.retryOf ? `Retry of ${summary.retryOf}` : '12:15 AM IST schedule', 0)]
  if (summary.stockReadAt) rows.push(row('stock', summary.stockReadAt, 'Stock checked',
    `${summary.products} pages across ${summary.families} colour lists`, summary.products))
  for (const event of events) {
    rows.push([event.id, run.id, istTimestamp(new Date(event.at)), mode, displayStage[event.status], event.family,
      event.pages, event.before.join(' → '), event.after.join(' → '),
      event.stock.map(colour => `${colour.label} ${colour.inStock}/${colour.sizes}, ${colour.units} units`).join(' · '),
      event.reason ?? '', event.href ?? ''])
  }
  if (run.finished_at) rows.push(row(`finished:${run.finished_at}`, run.finished_at, 'Run completed',
    [`${summary.changed} verified, ${summary.planned} planned`, run.status, run.error].filter(Boolean).join(' · '), summary.changed))
  return rows
}

/** Retry by stable event ID. Cells are RAW, including merchant-supplied labels. */
export async function mirrorSwatchRows(rows: ReturnType<typeof swatchSheetRows>) {
  const credentials = await loadCredentials()
  if (!credentials) throw new Error('Checklist credentials are unavailable')
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
  const sheets = google.sheets({ version: 'v4', auth })
  const { data } = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: SORT_SHEET_ID, ranges: [`${tab}!A9:L9`, `${tab}!A10:A`],
  })
  const [columns, ids] = data.valueRanges ?? []
  const actual = columns?.values?.[0] ?? []
  if (actual.length !== header.length || header.some((cell, index) => cell !== actual[index])) {
    throw new Error('Swatch Order Timeline header could not be verified')
  }
  const alreadyWritten = new Set((ids?.values ?? []).map(row => String(row[0])))
  const pending = rows.filter(row => !alreadyWritten.has(String(row[0])))
  if (!pending.length) return
  await sheets.spreadsheets.values.append({
    spreadsheetId: SORT_SHEET_ID, range: `${tab}!A9:L`, insertDataOption: 'INSERT_ROWS',
    valueInputOption: 'RAW', requestBody: { values: pending },
  })
}
