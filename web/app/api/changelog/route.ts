import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { loadCredentials } from '@/lib/change-log'
import { MASTER_CHANGELOG_TAB, masterChangelogSheetId, normaliseRows, type ChangelogEntry } from '@/lib/website-changelog'

export const runtime = 'nodejs'

const TTL = 60_000
let cache: { at: number; sheetId: string; entries: ChangelogEntry[] } | null = null

/**
 * GET → the website team's master change log, newest first, read live from Google Sheets
 * (60 s in-memory cache). Errors carry a `code` the page explains in plain words:
 * 'no-credentials' | 'not-shared' (+ serviceAccount, the email to share with) | 'not-found' | 'read-failed'.
 */
export async function GET() {
  if (!await getSessionUser()) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const sheetId = masterChangelogSheetId()
  if (cache && cache.sheetId === sheetId && Date.now() - cache.at < TTL) {
    return NextResponse.json({ entries: cache.entries, sheetId, fetchedAt: cache.at })
  }

  const creds = await loadCredentials()
  if (!creds) return NextResponse.json({ error: 'Google credentials are not set up on the server.', code: 'no-credentials', sheetId }, { status: 503 })
  const serviceAccount = typeof creds.client_email === 'string' ? creds.client_email : ''

  try {
    const { google } = await import('googleapis')
    const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] })
    const sheets = google.sheets({ version: 'v4', auth })
    const tab = `'${MASTER_CHANGELOG_TAB}'`
    // Time (C) and Doc (M) are often =HYPERLINK(...) cells: read them again as formulas to keep the links.
    const [shown, formulas] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: `${tab}!A1:M` }),
      sheets.spreadsheets.values.batchGet({ spreadsheetId: sheetId, ranges: [`${tab}!C1:C`, `${tab}!M1:M`], valueRenderOption: 'FORMULA' }),
    ])
    const [time, doc] = formulas.data.valueRanges ?? []
    const entries = normaliseRows(shown.data.values ?? [], { time: time?.values ?? [], doc: doc?.values ?? [] })
    cache = { at: Date.now(), sheetId, entries }
    return NextResponse.json({ entries, sheetId, fetchedAt: cache.at })
  } catch (e) {
    const err = e as { status?: number; code?: number | string; response?: { status?: number }; message?: string }
    const status = Number(err.status ?? err.response?.status ?? err.code)
    if (status === 403) {
      return NextResponse.json({
        error: 'The change log sheet is not shared with the Lister’s Google service account.',
        code: 'not-shared', serviceAccount, sheetId,
      }, { status: 403 })
    }
    if (status === 404 || status === 400) {
      return NextResponse.json({ error: `Could not find the sheet or its “${MASTER_CHANGELOG_TAB}” tab.`, code: 'not-found', sheetId }, { status: 404 })
    }
    return NextResponse.json({ error: err.message || 'Could not read the change log sheet.', code: 'read-failed', sheetId }, { status: 502 })
  }
}
