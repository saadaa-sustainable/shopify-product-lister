import { sendEmail } from '@/lib/email'

// Append change rows to Google Sheet tabs (non-blocking, fire-and-forget).
// Every call writes to the main `change_log` tab. Collection/metaobject actions
// are also mirrored to a dedicated `collection_changes` tab and emailed.
// Column F (`type`) labels each row 'New Addition' vs 'Change' — additive,
// old A:E rows still parse.
const MAIN_TAB = 'change_log'
const COLLECTION_TAB = 'collection_changes'
const HEADER = ['timestamp', 'user', 'role', 'action', 'details', 'type']

export type ChangeEntryType = 'New Addition' | 'Change'

/**
 * Label an action as a brand-new Shopify object vs a modification of an
 * existing one. Change-keywords win when both appear ("Collection Image
 * Updated" is a Change even though images get uploaded). Explicit
 * `opts.entryType` overrides. Unknown actions default to 'Change'.
 */
export function classifyAction(action: string): ChangeEntryType {
  if (/(updat|delet|remov|renam|reorder|edit|chang|revert|applied)/i.test(action)) return 'Change'
  if (/(creat|upload|add|duplicat|launch|new)/i.test(action)) return 'New Addition'
  return 'Change'
}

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function appendRow(sheets: any, sheetId: string, tab: string, values: string[]): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const meta: any = await sheets.spreadsheets.get({ spreadsheetId: sheetId, fields: 'sheets.properties' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const exists = (meta.data.sheets ?? []).some((s: any) => s.properties?.title === tab)
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: tab } } }] },
    })
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range: `${tab}!A1:F1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [HEADER] },
    })
  }
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId,
    range: `${tab}!A:F`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [values] },
  })
}

export async function logChange(
  userName: string,
  role: string,
  action: string,
  details: string,
  opts?: { imageUrl?: string; imageUrls?: string[]; entryType?: ChangeEntryType },
): Promise<void> {
  const creds   = await loadCredentials()
  const sheetId = process.env.GOOGLE_SHEET_ID
  if (!creds || !sheetId) return

  try {
    const { google } = await import('googleapis')
    const auth   = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
    const sheets = google.sheets({ version: 'v4', auth })

    const ts = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
    const entryType = opts?.entryType ?? classifyAction(action)
    const row = [ts, userName, role, action, details, entryType]

    await appendRow(sheets, sheetId, MAIN_TAB, row)

    // Mirror collection-related changes to the dedicated tab + send an email.
    if (/collection|metaobject/i.test(action)) {
      await appendRow(sheets, sheetId, COLLECTION_TAB, row)
      try {
        const urls = [opts?.imageUrl, ...(opts?.imageUrls ?? [])].filter((u): u is string => !!u)
        const preview = urls.length
          ? `<div style="margin-top:14px;text-align:center">${urls.map(u => `<img src="${u}" alt="" style="max-width:200px;max-height:240px;border-radius:10px;border:1px solid #eee;object-fit:contain;margin:4px" />`).join('')}</div>`
          : undefined
        await sendEmail(
          `${action} — ${details.slice(0, 70)}`,
          action,
          [
            { label: 'Action', value: action },
            { label: 'Type', value: entryType },
            { label: 'Details', value: details },
            { label: 'By', value: `${userName}${role ? ` (${role})` : ''}` },
            { label: 'Time', value: ts },
          ],
          preview,
        )
      } catch { /* email is best-effort */ }
    }
  } catch { /* non-blocking — never let this crash a request */ }
}
