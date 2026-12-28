import { after } from 'next/server'
import { sendEmail } from '@/lib/email'
import { sheetText } from '@/lib/safe-text'
import type { HistoryArea, HistoryImageChange } from '@/lib/lister-history'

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

export async function loadCredentials(): Promise<Record<string, unknown> | null> {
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
    requestBody: { values: [values.map(sheetText)] }, // names and reasons are typed by people: never a formula
  })
}

export async function logChange(
  userName: string,
  role: string,
  action: string,
  details: string,
  opts?: {
    imageUrl?: string
    imageUrls?: string[]
    entryType?: ChangeEntryType
    /** Also record this change in the page's own history panel (lib/lister-history). */
    history?: { area: HistoryArea; subjectId?: string; subject?: string; changes?: string[]; images?: HistoryImageChange[] }
    /** Structured before/after for the Lister database row (change_events), when the route has it. */
    db?: { before?: unknown; after?: unknown }
    /** The nightly child run this change belongs to (runIdFrom(req)); fills change_events.run_id. */
    runId?: string | null
  },
): Promise<void> {
  if (opts?.history) scheduleHistory(userName, role, action, details, opts.history)
  scheduleDb(userName, role, action, details, opts)
  scheduleMaster(userName, action, details, opts)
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

/**
 * Page history is written after the response is sent (next/server `after`), so it never slows a save
 * and — unlike a bare un-awaited promise — Vercel keeps the function alive until it finishes.
 * Outside a request (tests, scripts) it just runs detached. A history failure never fails the save.
 */
function scheduleHistory(
  userName: string,
  role: string,
  action: string,
  details: string,
  h: { area: HistoryArea; subjectId?: string; subject?: string; changes?: string[]; images?: HistoryImageChange[] },
): void {
  const run = async () => {
    try {
      const [{ appendListerHistory }, { clientFromEnv }] = await Promise.all([import('@/lib/lister-history'), import('@/lib/shopify-client')])
      await appendListerHistory(clientFromEnv(), h.area, {
        by: userName, role, action,
        subjectId: h.subjectId, subject: h.subject,
        changes: h.changes?.length ? h.changes : [details],
        images: h.images,
      })
    } catch (e) {
      console.error('[lister-history]', h.area, action, e instanceof Error ? e.message : e)
    }
  }
  try { after(run) } catch { void run() }
}

/**
 * Every logChange also lands in the Lister database (change_events) — one hook, so each of the ~40
 * routes that log to the sheet is recorded without touching them. Runs after the response like the
 * page history; recordChange never throws and is a no-op when the database is switched off.
 */
function scheduleDb(userName: string, role: string, action: string, details: string, opts?: Parameters<typeof logChange>[4]): void {
  const run = async () => {
    const { recordChange, changeArea, changeTarget } = await import('@/lib/lister-db')
    const h = opts?.history
    const area = h?.area ?? changeArea(action)
    const target = h?.subjectId ? { ...changeTarget(action, details, area), id: h.subjectId, ...(h.subject ? { label: h.subject } : {}) } : changeTarget(action, details, area)
    const imgBefore = h?.images?.filter(i => i.before.length).map(i => ({ field: i.field, urls: i.before }))
    await recordChange({
      area, action, target,
      summary: details ? `${action}: ${details}` : action,
      before: opts?.db?.before ?? (imgBefore?.length ? { images: imgBefore } : null),
      after: opts?.db?.after ?? {
        ...(h?.changes?.length ? { changes: h.changes } : {}),
        ...(h?.images?.length ? { images: h.images.map(i => ({ field: i.field, urls: i.after })) } : {}),
        ...(role ? { role } : {}),
        type: opts?.entryType ?? classifyAction(action),
      },
      actor: { label: userName || 'unknown' },
      runId: opts?.runId ?? null,
    })
  }
  try { after(run) } catch { void run() }
}

/**
 * Site-changing actions are also mirrored into the website team's "Master Change Log 2.0" sheet
 * (lib/master-change-log — spec ~/Documents/standards/MASTER-CHANGE-LOG.md), after the response
 * like the page history. Skipped actions (sign-ins, drafts, single-image edits) stay Lister-only.
 */
function scheduleMaster(userName: string, action: string, details: string, opts?: Parameters<typeof logChange>[4]): void {
  const run = async () => {
    const { isSiteChange, masterRow, appendMasterChange } = await import('@/lib/master-change-log')
    if (!isSiteChange(action)) return
    const creds = await loadCredentials()
    if (!creds) return
    await appendMasterChange(creds, masterRow({ at: new Date(), by: userName, action, details, area: opts?.history?.area, before: opts?.db?.before, after: opts?.db?.after }))
  }
  try { after(run) } catch { void run() }
}
