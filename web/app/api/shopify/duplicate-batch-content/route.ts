import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import path from 'path'
import fs from 'fs'

export const runtime = 'nodejs'

function loadCredentials(): Record<string, unknown> | null {
  try {
    const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
    if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    const fp = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH
    if (fp) {
      for (const p of [path.resolve(process.cwd(), fp), path.resolve(process.cwd(), '..', fp)])
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'))
    }
  } catch { /* */ }
  return null
}

export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  const tabName = req.nextUrl.searchParams.get('tab')
  if (!tabName) {
    return NextResponse.json({ error: 'Tab name required' }, { status: 400 })
  }

  const sheetId = process.env.DUPLICATE_SHEET_ID || process.env.GOOGLE_SHEET_ID
  const creds = loadCredentials()

  if (!creds || !sheetId) {
    return NextResponse.json({ error: 'Sheets not configured' }, { status: 500 })
  }

  try {
    const { google } = await import('googleapis')
    const auth = new google.auth.GoogleAuth({
      credentials: creds,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    })
    const sheets = google.sheets({ version: 'v4', auth })

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `'${tabName}'!A:B`,
    })

    const rows = response.data.values ?? []

    return NextResponse.json({
      tabName,
      header: rows[0] ?? [],
      rows: rows.slice(1),
    })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Failed to fetch sheet content' },
      { status: 500 }
    )
  }
}
