import path from 'path'
import fs from 'fs'

const OVERRIDE_TAB = 'user_passwords'

function loadCredentials(): Record<string, unknown> | null {
  try {
    const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
    if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))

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
  } catch { /* fall through */ }
  return null
}

async function getSheetsClient() {
  const creds = loadCredentials()
  const sheetId = process.env.GOOGLE_SHEET_ID
  if (!creds || !sheetId) return null
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({
    credentials: creds,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
  return { sheets: google.sheets({ version: 'v4', auth }), sheetId }
}

// Simple in-process cache to avoid hammering Sheets on every login
const cache = new Map<string, { pw: string; ts: number }>()
const CACHE_TTL = 5 * 60 * 1000 // 5 min

export async function getPasswordOverride(email: string): Promise<string | null> {
  const cached = cache.get(email)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.pw

  try {
    const client = await getSheetsClient()
    if (!client) return null

    const res = await client.sheets.spreadsheets.values.get({
      spreadsheetId: client.sheetId,
      range: `${OVERRIDE_TAB}!A:B`,
    })
    const rows: string[][] = (res.data.values ?? []) as string[][]
    for (const row of rows) {
      if (row[0]?.toLowerCase() === email.toLowerCase() && row[1]) {
        cache.set(email, { pw: row[1], ts: Date.now() })
        return row[1]
      }
    }
  } catch { /* Sheets unavailable — fall back to env var password */ }

  return null
}

export async function setPasswordOverride(email: string, newPassword: string): Promise<void> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')

  // Ensure the tab exists
  const meta = await client.sheets.spreadsheets.get({
    spreadsheetId: client.sheetId,
    fields: 'sheets.properties.title',
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const titles = (meta.data.sheets ?? []).map((s: any) => s.properties?.title ?? '')

  if (!titles.includes(OVERRIDE_TAB)) {
    // Create the tab
    await client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: client.sheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: OVERRIDE_TAB } } }],
      },
    })
    // Write header
    await client.sheets.spreadsheets.values.update({
      spreadsheetId: client.sheetId,
      range: `${OVERRIDE_TAB}!A1:B1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [['email', 'password']] },
    })
  }

  // Read existing rows to find if email already has an entry
  const res = await client.sheets.spreadsheets.values.get({
    spreadsheetId: client.sheetId,
    range: `${OVERRIDE_TAB}!A:B`,
  })
  const rows: string[][] = (res.data.values ?? []) as string[][]
  const rowIndex = rows.findIndex(r => r[0]?.toLowerCase() === email.toLowerCase())

  if (rowIndex >= 1) {
    // Update existing row (1-indexed, +1 for sheet)
    await client.sheets.spreadsheets.values.update({
      spreadsheetId: client.sheetId,
      range: `${OVERRIDE_TAB}!A${rowIndex + 1}:B${rowIndex + 1}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[email, newPassword]] },
    })
  } else {
    // Append new row
    await client.sheets.spreadsheets.values.append({
      spreadsheetId: client.sheetId,
      range: `${OVERRIDE_TAB}!A1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[email, newPassword]] },
    })
  }

  // Update cache
  cache.set(email, { pw: newPassword, ts: Date.now() })
}
