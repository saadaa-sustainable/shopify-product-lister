import { PRODUCTION_SHEET_ID } from '@/lib/discontinue'
import { loadCredentials } from '@/lib/change-log'

/** Days of stock per product code from the production sheet, tab "OOS as per Production Plan", block "BY PRODUCT CODE", column
 *  "Current Stock Days". Owner, 23 Dec 2026: "we need to use this sheet only for DOH". */
export const OOS_TAB = 'OOS as per Production Plan'
const MIN_CODES = 40   // the block lists about 85 codes; far fewer means the sheet is mid-refresh or its layout changed

const text = (v: unknown) => String(v ?? '').trim()

/** Tab rows 1-n to code -> days, rounded as the sheet shows them. The block starts at its title cell "BY PRODUCT CODE"; codes sit in
 *  that column and the headers in the next 2 rows. Other blocks of the tab repeat the same header names, so only the first match right
 *  of the title counts. A code with no daily order quantity (DOQ) shows 0 days in the sheet even with stock, which is no figure, so it
 *  is left out of the map. */
export function parseOosDoh(values: readonly (readonly unknown[])[]): Map<string, number> {
  const top = values.findIndex(r => r.some(c => text(c) === 'BY PRODUCT CODE'))
  const code = top < 0 ? -1 : values[top].findIndex(c => text(c) === 'BY PRODUCT CODE')
  const col = (name: string) => {
    for (const r of values.slice(top, top + 3)) { const i = r.findIndex((c, j) => j > code && text(c) === name); if (i > -1) return i }
    return -1
  }
  const days = col('Current Stock Days'), doq = col('DOQ')
  if (code < 0 || days < 0 || doq < 0) throw new Error(`"${OOS_TAB}": BY PRODUCT CODE, DOQ or Current Stock Days column not found`)
  const out = new Map<string, number>()
  for (const r of values.slice(top + 1)) {
    const c = text(r[code]).toUpperCase(), d = r[days]
    if (!/^S[DMU][A-Z0-9]{2,}$/.test(c) || out.has(c) || typeof d !== 'number' || !(Number(r[doq]) > 0)) continue
    out.set(c, Math.round(d))
  }
  if (out.size < MIN_CODES) throw new Error(`"${OOS_TAB}" gave days of stock for only ${out.size} product codes`)
  return out
}

/** Throws when the sheet can't be read: no price drop list is built on missing days of stock. */
export async function readOosDoh(): Promise<Map<string, number>> {
  const creds = await loadCredentials()
  if (!creds) throw new Error('Production sheet not read: no Google service account')
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] })
  const r = await google.sheets({ version: 'v4', auth }).spreadsheets.values.get({
    spreadsheetId: PRODUCTION_SHEET_ID, range: `'${OOS_TAB}'!A1:EZ400`, valueRenderOption: 'UNFORMATTED_VALUE' })
  return parseOosDoh(r.data.values ?? [])
}
