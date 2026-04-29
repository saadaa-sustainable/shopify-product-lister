// Append a row to the fake_price_campaigns Google Sheet tab (non-blocking).
// Creates the tab + headers on first call if missing.
const TAB    = 'fake_price_campaigns'
const HEADER = ['timestamp', 'user', 'role', 'action', 'campaign', 'tag', 'theme', 'products', 'status']

async function loadCredentials(): Promise<Record<string, unknown> | null> {
  try {
    const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
    if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    const fp = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH
    if (fp) {
      const { default: path } = await import('path')
      const { default: fs } = await import('fs')
      for (const p of [path.resolve(process.cwd(), fp), path.resolve(process.cwd(), '..', fp)])
        if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'))
    }
  } catch { /* */ }
  return null
}

export async function logFakePriceAction(params: {
  userName: string
  role: string
  action: 'Applied' | 'Reverted' | 'Scheduled' | 'Deleted'
  campaignLabel: string
  tag: string
  themeName: string
  productCount: number
  status: string
}): Promise<void> {
  const creds   = await loadCredentials()
  const sheetId = process.env.GOOGLE_SHEET_ID
  if (!creds || !sheetId) return

  try {
    const { google } = await import('googleapis')
    const auth   = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
    const sheets = google.sheets({ version: 'v4', auth })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const meta: any = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'sheets.properties' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const exists = (meta.data.sheets ?? []).some((s: any) => s.properties?.title === TAB)
    if (!exists) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: sheetId,
        requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] },
      })
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `${TAB}!A1:I1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [HEADER] },
      })
    }

    const ts = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${TAB}!A:I`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[
          ts,
          params.userName,
          params.role,
          params.action,
          params.campaignLabel,
          params.tag,
          params.themeName,
          params.productCount,
          params.status,
        ]],
      },
    })
  } catch { /* non-blocking — never crash a request */ }
}
