import { NextRequest, NextResponse } from 'next/server'
import type { UploadOutcome } from '@/context/wizard'
import path from 'path'
import fs from 'fs'

export const runtime = 'nodejs'

interface SheetsBody {
  outcomes: UploadOutcome[]
  inputRows: Record<string, string>[]
  storeDomain: string
}

const OUTPUT_COLS = ['timestamp','status','shopify_id','shopify_handle','shopify_url','metafields_summary','channels_published','errors']

function loadCredentials(): Record<string, unknown> | null {
  // Option 1: base64-encoded JSON in env var (for Vercel / production)
  const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
  if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))

  // Option 2: file path (for local dev) — try cwd, then parent
  const filePath = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH
  if (filePath) {
    const candidates = [
      path.resolve(process.cwd(), filePath),
      path.resolve(process.cwd(), '..', filePath),
    ]
    for (const p of candidates) {
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'))
    }
  }

  return null
}

export async function POST(req: NextRequest) {
  const sheetId = process.env.GOOGLE_SHEET_ID

  let creds: Record<string, unknown> | null = null
  try {
    creds = loadCredentials()
  } catch (e) {
    return NextResponse.json({ skipped: true, reason: `Credentials parse error: ${String(e)}` })
  }

  if (!creds || !sheetId) {
    const reason = !sheetId ? 'GOOGLE_SHEET_ID not set' : 'Google credentials not configured'
    return NextResponse.json({ skipped: true, reason })
  }

  const { outcomes, inputRows } = (await req.json()) as SheetsBody
  const storeDomain = process.env.SHOPIFY_STORE ?? ''

  try {
    const { google } = await import('googleapis')
    const auth = new google.auth.GoogleAuth({
      credentials: creds,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    })
    const sheets = google.sheets({ version: 'v4', auth })

    // Resolve which tab to write to: env var → auto-detect first sheet title
    let tab = process.env.GOOGLE_SHEET_WORKSHEET ?? ''
    if (!tab) {
      const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'sheets.properties.title' })
      tab = meta.data.sheets?.[0]?.properties?.title ?? ''
    }

    // Determine headers
    const inputCols = inputRows.length > 0 ? Object.keys(inputRows[0]) : []
    const headers = [...OUTPUT_COLS, ...inputCols.filter(c => !OUTPUT_COLS.includes(c))]

    // Check if sheet is empty (row 1)
    const existingRes = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: tab ? `${tab}!A1:A1` : 'A1:A1',
    })
    const isEmpty = !existingRes.data.values?.length

    const targetRange = tab ? `${tab}!A1` : 'A1'

    if (isEmpty) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: targetRange,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [headers] },
      })
    }

    // Build rows
    const rows = outcomes.map((outcome, i) => {
      const inputRow = inputRows[i] ?? {}
      const shopifyUrl = outcome.shopifyId && storeDomain
        ? `https://${storeDomain}/admin/products/${outcome.shopifyId}`
        : ''
      const mfOk  = outcome.metafields.filter(m => m.status === 'ok').length
      const mfAll = outcome.metafields.length
      const mfErr = outcome.metafields.filter(m => m.status === 'error').length
      let mfSummary = mfAll ? `${mfOk}/${mfAll} ok` : ''
      if (mfErr) mfSummary += ` · ${mfErr} failed`

      const errors: string[] = []
      if (outcome.productError) errors.push(`Product: ${outcome.productError}`)
      for (const m of outcome.metafields) { if (m.status === 'error') errors.push(`${m.namespace}.${m.key}: ${m.detail}`) }
      for (const e of outcome.channelsErrors) errors.push(`channels: ${e}`)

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

      return headers.map(h => (h in outVals ? outVals[h] : (inputRow[h] ?? '')))
    })

    const appendRange = tab ? `${tab}!A1` : 'A1'
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: appendRange,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: rows },
    })

    return NextResponse.json({ written: rows.length })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
