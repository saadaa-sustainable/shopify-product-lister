import { NextResponse } from 'next/server'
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

interface DuplicateBatch {
  tabName: string
  timestamp: string
  count: number
  originalPrice: string
  newPrice: string
}

export async function GET() {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  const sheetId = process.env.DUPLICATE_SHEET_ID || process.env.GOOGLE_SHEET_ID
  const creds = loadCredentials()

  if (!creds || !sheetId) {
    return NextResponse.json({ batches: [], reason: 'Sheets not configured' })
  }

  try {
    const { google } = await import('googleapis')
    const auth = new google.auth.GoogleAuth({
      credentials: creds,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    })
    const sheets = google.sheets({ version: 'v4', auth })

    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: sheetId })
    const allSheets = spreadsheet.data.sheets ?? []

    const batches: DuplicateBatch[] = []

    for (const sheet of allSheets) {
      const title = sheet.properties?.title ?? ''
      if (!title) continue

      try {
        const range = `'${title}'!A1:B1`
        const headerRes = await sheets.spreadsheets.values.get({
          spreadsheetId: sheetId,
          range,
        })

        const headerRow = headerRes.data.values?.[0] ?? []
        const headerA = String(headerRow[0] ?? '')
        const headerB = String(headerRow[1] ?? '')

        const origMatch = headerA.match(/ORIGINAL URL (\d+)/)
        const testMatch = headerB.match(/TEST PRICE URL (\d+)/)

        if (origMatch && testMatch) {
          const countRange = `'${title}'!A:A`
          const countRes = await sheets.spreadsheets.values.get({
            spreadsheetId: sheetId,
            range: countRange,
          })
          const rowCount = (countRes.data.values?.length ?? 1) - 1

          batches.push({
            tabName: title,
            timestamp: '',
            count: rowCount,
            originalPrice: origMatch[1],
            newPrice: testMatch[1],
          })
        }
      } catch {
        // Skip tabs that can't be read
      }
    }

    return NextResponse.json({ batches })
  } catch (e) {
    console.error('duplicate-batches error:', e)
    return NextResponse.json(
      { batches: [], error: e instanceof Error ? e.message : 'Unknown error' },
      { status: 500 }
    )
  }
}
