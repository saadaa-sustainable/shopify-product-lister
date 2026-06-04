import type { UserRole } from './auth'

const AUTH_USERS_TAB = 'auth_users'
// Columns: email | name | role | password | position | added_at
const COLS = { email: 0, name: 1, role: 2, password: 3, position: 4, added_at: 5 }

export interface SheetUser {
  email: string
  name: string
  role: UserRole
  password: string
  position: number
  addedAt: string
}

// ── Google Sheets client ─────────────────────────────────────────────────────

async function loadCredentials(): Promise<Record<string, unknown> | null> {
  try {
    const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64
    if (b64) return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    const filePath = process.env.GOOGLE_SHEETS_CREDENTIALS_PATH
    if (filePath) {
      const { default: path } = await import('path')
      const { default: fs } = await import('fs')
      const candidates = [path.resolve(process.cwd(), filePath), path.resolve(process.cwd(), '..', filePath)]
      for (const p of candidates) if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'))
    }
  } catch { /* fall through */ }
  return null
}

async function getSheetsClient() {
  const creds = await loadCredentials()
  const sheetId = process.env.GOOGLE_SHEET_ID
  if (!creds || !sheetId) return null
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
  return { sheets: google.sheets({ version: 'v4', auth }), sheetId }
}

// ── Simple in-process cache ──────────────────────────────────────────────────

let _cache: SheetUser[] | null = null
let _cacheTs = 0
const CACHE_TTL = 3 * 60 * 1000 // 3 min

function invalidateCache() { _cache = null; _cacheTs = 0 }

// ── Ensure auth_users tab exists ─────────────────────────────────────────────

async function ensureTab(client: Awaited<ReturnType<typeof getSheetsClient>>) {
  if (!client) return false
  const meta = await client.sheets.spreadsheets.get({ spreadsheetId: client.sheetId, fields: 'sheets.properties.title' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const titles: string[] = (meta.data.sheets ?? []).map((s: any) => s.properties?.title ?? '')
  if (!titles.includes(AUTH_USERS_TAB)) {
    await client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: client.sheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: AUTH_USERS_TAB } } }] },
    })
    await client.sheets.spreadsheets.values.update({
      spreadsheetId: client.sheetId,
      range: `${AUTH_USERS_TAB}!A1:F1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [['email', 'name', 'role', 'password', 'position', 'added_at']] },
    })
    return true // newly created
  }
  return false
}

// ── Public API ───────────────────────────────────────────────────────────────

export async function getAuthUsers(): Promise<SheetUser[]> {
  if (_cache && Date.now() - _cacheTs < CACHE_TTL) return _cache

  const client = await getSheetsClient()
  if (!client) return []

  await ensureTab(client)

  const res = await client.sheets.spreadsheets.values.get({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A:F`,
  })
  const rows: string[][] = (res.data.values ?? []) as string[][]

  // Skip header row
  const users: SheetUser[] = rows
    .slice(1)
    .filter(r => r[COLS.email])
    .map((r, i) => ({
      email:    r[COLS.email]    ?? '',
      name:     r[COLS.name]     ?? '',
      role:     (r[COLS.role]    ?? 'uploader') as UserRole,
      password: r[COLS.password] ?? '',
      position: Number(r[COLS.position]) || i + 1,
      addedAt:  r[COLS.added_at] ?? '',
    }))
    .sort((a, b) => a.position - b.position)

  // Seed from USERS env var if sheet is empty
  if (users.length === 0) {
    const envUsers = getEnvUsers()
    if (envUsers.length > 0) {
      await seedFromEnv(client, envUsers)
      return getAuthUsers() // re-fetch after seeding
    }
  }

  _cache = users
  _cacheTs = Date.now()
  return users
}

async function seedFromEnv(client: Awaited<ReturnType<typeof getSheetsClient>>, users: { email: string; name: string; role: string; password: string }[]) {
  if (!client) return
  const rows = users.map((u, i) => [u.email, u.name, u.role, u.password, String(i + 1), new Date().toISOString()])
  await client.sheets.spreadsheets.values.append({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: rows },
  })
}

export async function addAuthUser(user: Omit<SheetUser, 'position' | 'addedAt'>): Promise<void> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')

  await ensureTab(client)
  const existing = await getAuthUsers()
  const position = (existing.length > 0 ? Math.max(...existing.map(u => u.position)) : 0) + 1
  const newRow   = [user.email, user.name, user.role, user.password, String(position), new Date().toISOString()]

  await client.sheets.spreadsheets.values.append({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [newRow] },
  })
  invalidateCache()
}

export async function removeAuthUser(email: string): Promise<void> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')

  const res = await client.sheets.spreadsheets.values.get({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A:A`,
  })
  const rows: string[][] = (res.data.values ?? []) as string[][]
  const rowIndex = rows.findIndex((r, i) => i > 0 && r[0]?.toLowerCase() === email.toLowerCase())
  if (rowIndex < 1) return

  // Get the actual sheet gid to delete the row
  const meta = await client.sheets.spreadsheets.get({ spreadsheetId: client.sheetId, fields: 'sheets.properties' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sheet = (meta.data.sheets ?? []).find((s: any) => s.properties?.title === AUTH_USERS_TAB)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gid = (sheet as any)?.properties?.sheetId ?? 0

  await client.sheets.spreadsheets.batchUpdate({
    spreadsheetId: client.sheetId,
    requestBody: {
      requests: [{ deleteDimension: { range: { sheetId: gid, dimension: 'ROWS', startIndex: rowIndex, endIndex: rowIndex + 1 } } }],
    },
  })
  invalidateCache()
}

export async function updateAuthUserPassword(email: string, newPassword: string): Promise<void> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')

  const res = await client.sheets.spreadsheets.values.get({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A:F`,
  })
  const rows: string[][] = (res.data.values ?? []) as string[][]
  const rowIndex = rows.findIndex((r, i) => i > 0 && r[0]?.toLowerCase() === email.toLowerCase())
  if (rowIndex < 1) return

  await client.sheets.spreadsheets.values.update({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!D${rowIndex + 1}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[newPassword]] },
  })
  invalidateCache()
}

export async function updateAuthUserRole(email: string, role: UserRole): Promise<void> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')

  const res = await client.sheets.spreadsheets.values.get({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A:A`,
  })
  const rows: string[][] = (res.data.values ?? []) as string[][]
  const rowIndex = rows.findIndex((r, i) => i > 0 && r[0]?.toLowerCase() === email.toLowerCase())
  if (rowIndex < 1) return

  await client.sheets.spreadsheets.values.update({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!C${rowIndex + 1}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [[role]] },
  })
  invalidateCache()
}

// ── Env var fallback ─────────────────────────────────────────────────────────

export function getEnvUsers(): { email: string; name: string; role: string; password: string }[] {
  const raw = process.env.USERS
  if (!raw) return []
  try { return JSON.parse(raw) } catch { return [] }
}

// Legacy compat — used by getSessionUser lookup (role/name only, not password)
export async function getPasswordOverride(email: string): Promise<string | null> {
  const users = await getAuthUsers()
  const u = users.find(u => u.email.toLowerCase() === email.toLowerCase())
  return u?.password ?? null
}
