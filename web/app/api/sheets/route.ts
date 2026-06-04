import { NextRequest, NextResponse } from 'next/server'
import type { UploadOutcome } from '@/context/wizard'
import path from 'path'
import fs from 'fs'
import { getActiveBrand } from '@/lib/brands/server'

export const runtime = 'nodejs'

interface SheetsBody {
  outcomes: UploadOutcome[]
  inputRows: Record<string, string>[]
}

const OUTPUT_COLS = ['timestamp','status','shopify_id','shopify_handle','shopify_url','metafields_summary','channels_published','errors']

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

// Wrap sheet name in single quotes for A1 notation if it contains spaces or special chars
function a1Tab(name: string): string {
  if (!name) return ''
  return /[ '!]/.test(name) ? `'${name.replace(/'/g, "\\'")}'` : name
}

export async function POST(req: NextRequest) {
  const brand = await getActiveBrand()

  if (!brand.features.sheetsLog) {
    return NextResponse.json({ skipped: true, reason: 'sheets disabled for brand' })
  }

  const sheetId = process.env[brand.sheets.sheetIdEnvKey]
  const creds   = loadCredentials()

  if (!creds || !sheetId) {
    return NextResponse.json({ skipped: true, reason: !sheetId ? 'GOOGLE_SHEET_ID not set' : 'Credentials not configured' })
  }

  let body: SheetsBody
  try {
    body = await req.json()
  } catch (e) {
    return NextResponse.json({ error: `Bad request body: ${String(e)}` }, { status: 400 })
  }

  const { outcomes, inputRows } = body
  if (!outcomes?.length) {
    return NextResponse.json({ skipped: true, reason: 'No outcomes to log' })
  }

  const storeDomain = process.env[brand.shopify.storeEnvKey] ?? ''

  try {
    const { google } = await import('googleapis')
    const auth   = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
    const sheets = google.sheets({ version: 'v4', auth })

    // Auto-detect first sheet title
    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: sheetId })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const firstTitle: string = (spreadsheet.data.sheets as any[])?.[0]?.properties?.title ?? ''
    const tab = a1Tab(firstTitle)

    // Determine column headers (OUTPUT_COLS + any extra input columns)
    const inputCols = inputRows?.length > 0 ? Object.keys(inputRows[0]) : []
    const headers   = [...OUTPUT_COLS, ...inputCols.filter(c => !OUTPUT_COLS.includes(c))]

    // Count existing rows via column A to find next write position
    const colARange = tab ? `${tab}!A:A` : 'A:A'
    const existing  = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: colARange })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const existingRows: number = (existing.data.values as any[] | null | undefined)?.length ?? 0

    // Always update header row to fix stale column order (e.g. missing channels_published)
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range: tab ? `${tab}!A1` : 'A1',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [headers] },
    })

    // Build data rows
    const rows = outcomes.map((outcome, i) => {
      const inputRow = inputRows?.[i] ?? {}
      const shopifyUrl = outcome.shopifyId && storeDomain
        ? `https://${storeDomain}/admin/products/${outcome.shopifyId}` : ''
      const mfOk  = outcome.metafields.filter(m => m.status === 'ok').length
      const mfAll = outcome.metafields.length
      const mfErr = outcome.metafields.filter(m => m.status === 'error').length
      let mfSummary = mfAll ? `${mfOk}/${mfAll} ok` : ''
      if (mfErr) mfSummary += ` · ${mfErr} failed`

      const errors: string[] = []
      if (outcome.productError) errors.push(`Product: ${outcome.productError}`)
      outcome.metafields.filter(m => m.status === 'error').forEach(m => errors.push(`${m.namespace}.${m.key}: ${m.detail}`))
      outcome.channelsErrors.forEach(e => errors.push(`channels: ${e}`))

      const outVals: Record<string, string> = {
        timestamp:          new Date().toISOString().slice(0, 19),
        status:             outcome.status,
        shopify_id:         outcome.shopifyId ?? '',
        shopify_handle:     outcome.handle ?? '',
        shopify_url:        shopifyUrl,
        metafields_summary: mfSummary,
        channels_published: String(outcome.channelsPublished),
        errors:             errors.join(' | '),
      }

      return headers.map(h => (h in outVals ? outVals[h] : String(inputRow[h] ?? '')))
    })

    // Write starting at row AFTER last existing row (minimum row 2 to leave header)
    const startRow = Math.max(existingRows + 1, 2)
    const writeRange = tab ? `${tab}!A${startRow}` : `A${startRow}`
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range:             writeRange,
      valueInputOption:  'USER_ENTERED',
      requestBody:       { values: rows },
    })

    return NextResponse.json({ written: rows.length, tab: firstTitle, startRow })

  } catch (e) {
    console.error('[sheets/route] Error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
