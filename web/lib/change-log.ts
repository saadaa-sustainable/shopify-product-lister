// Append a row to the change_log Google Sheet tab (non-blocking, fire-and-forget).
// Creates the tab + headers on first call if missing.
const TAB    = 'change_log'
const HEADER = ['timestamp', 'user', 'role', 'action', 'details']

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

export async function logChange(
  userName: string,
  role: string,
  action: string,
  details: string,
  sheetId?: string,
): Promise<void> {
  const creds = await loadCredentials()
  const id    = sheetId ?? process.env.GOOGLE_SHEET_ID
  if (!creds || !id) return

  try {
    const { google } = await import('googleapis')
    const auth   = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
    const sheets = google.sheets({ version: 'v4', auth })

    // Create tab + headers if missing
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const meta: any = await sheets.spreadsheets.get({ spreadsheetId: id, fields: 'sheets.properties' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const exists = (meta.data.sheets ?? []).some((s: any) => s.properties?.title === TAB)
    if (!exists) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: id,
        requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] },
      })
      await sheets.spreadsheets.values.update({
        spreadsheetId: id,
        range: `${TAB}!A1:E1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [HEADER] },
      })
    }

    const ts = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    await sheets.spreadsheets.values.append({
      spreadsheetId: id,
      range: `${TAB}!A:E`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[ts, userName, role, action, details]] },
    })
  } catch { /* non-blocking — never let this crash a request */ }
}
