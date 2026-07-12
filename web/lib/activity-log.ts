// Image activity log — appends events to the `ImageActivity` tab of the main
// Google Sheet (tab + header created on first write, same pattern as change-log).
// Fire-and-forget safe: never throws, no-ops silently when Sheets is unconfigured.
// Call as `void logImageActivity(...)` so it never blocks a response.

const TAB = 'ImageActivity'
const HEADER = ['timestamp', 'user', 'action', 'productHandle', 'productTitle', 'details', 'count']

export type ImageActivityAction = 'added' | 'deleted' | 'renamed' | 'reordered'

export interface ImageActivityEvent {
  user: string
  action: ImageActivityAction
  productHandle: string
  productTitle?: string
  details: string
  count?: number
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
async function sheetsClient(scopes: string[]): Promise<{ sheets: any; sheetId: string } | null> {
  const creds = await loadCredentials()
  const sheetId = process.env.GOOGLE_SHEET_ID
  if (!creds || !sheetId) return null
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes })
  return { sheets: google.sheets({ version: 'v4', auth }), sheetId }
}

/**
 * Best-effort product handle/title lookup for log rows. Read-only, never throws.
 * Accepts a numeric id or a `gid://shopify/Product/...` GID.
 */
export async function fetchProductMeta(
  productId: string | number,
): Promise<{ handle: string; title: string } | null> {
  try {
    const store = process.env.SHOPIFY_STORE
    const token = process.env.SHOPIFY_ACCESS_TOKEN
    const version = process.env.SHOPIFY_API_VERSION ?? '2025-10'
    if (!store || !token) return null
    const id = String(productId).replace(/^gid:\/\/shopify\/Product\//, '')
    const res = await fetch(`https://${store}/admin/api/${version}/products/${id}.json?fields=title,handle`, {
      headers: { 'X-Shopify-Access-Token': token },
    })
    if (!res.ok) return null
    const product = (await res.json())?.product
    if (!product) return null
    return { handle: String(product.handle ?? ''), title: String(product.title ?? '') }
  } catch {
    return null
  }
}

export async function logImageActivity(event: ImageActivityEvent): Promise<void> {
  try {
    const client = await sheetsClient(['https://www.googleapis.com/auth/spreadsheets'])
    if (!client) return
    const { sheets, sheetId } = client

    // Create the tab + header row on first write.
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
        range: `${TAB}!A1:G1`,
        valueInputOption: 'RAW',
        requestBody: { values: [HEADER] },
      })
    }

    const row = [
      new Date().toISOString(),
      event.user,
      event.action,
      event.productHandle,
      event.productTitle ?? '',
      event.details,
      event.count != null ? String(event.count) : '',
    ]
    // RAW keeps the ISO timestamp as a plain string so reads round-trip exactly.
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${TAB}!A:G`,
      valueInputOption: 'RAW',
      requestBody: { values: [row] },
    })
  } catch { /* non-blocking — never let logging crash a request */ }
}

export interface ImageActivityRecord {
  ts: string
  user: string
  action: string
  productHandle: string
  productTitle: string
  details: string
  count?: number
}

/**
 * Read the activity log, newest-first, capped at `limit` rows.
 * Returns [] when Sheets is unconfigured, the tab is missing, or a read fails.
 */
export async function readImageActivity(limit = 200): Promise<ImageActivityRecord[]> {
  try {
    const client = await sheetsClient(['https://www.googleapis.com/auth/spreadsheets.readonly'])
    if (!client) return []
    const { sheets, sheetId } = client

    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `${TAB}!A2:G`,
    })
    const rows: unknown[][] = res.data.values ?? []
    return rows
      .map((r): ImageActivityRecord => {
        const rawCount = Number(r[6])
        return {
          ts: String(r[0] ?? ''),
          user: String(r[1] ?? ''),
          action: String(r[2] ?? ''),
          productHandle: String(r[3] ?? ''),
          productTitle: String(r[4] ?? ''),
          details: String(r[5] ?? ''),
          count: r[6] !== undefined && r[6] !== '' && Number.isFinite(rawCount) ? rawCount : undefined,
        }
      })
      .filter(e => e.ts)
      .sort((a, b) => b.ts.localeCompare(a.ts)) // ISO timestamps sort lexicographically
      .slice(0, limit)
  } catch {
    // Tab missing or Sheets unreachable — the timeline is best-effort.
    return []
  }
}
