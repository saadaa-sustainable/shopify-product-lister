import type { UserRole } from './auth'
import { sheetText } from './safe-text'

const AUTH_USERS_TAB = 'auth_users'
// Columns: email | name | role | password | position | added_at | invited_by | last_login | picture
// `password` stays so older sheets still line up; sign-in is Google now, so it is never read.
const COLS = { email: 0, name: 1, role: 2, password: 3, position: 4, added_at: 5, invited_by: 6, last_login: 7, picture: 8, notes: 9, logins: 10, status: 11 }
const HEADER = ['email', 'name', 'role', 'password', 'position', 'added_at', 'invited_by', 'last_login', 'picture', 'notes', 'logins', 'status']
export type MemberStatus = 'active' | 'deactivated'
/** How many sign-in timestamps to keep per member — enough for a 30-day count, not a log. */
const LOGIN_HISTORY = 60

export interface SheetUser {
  email: string
  name: string
  role: UserRole
  password: string
  position: number
  addedAt: string
  invitedBy: string
  /** ISO timestamp of the last Google sign-in. Empty means invited but never signed in. */
  lastLogin: string
  picture: string
  /** Free text an admin leaves about the member — why they were added, what they need. */
  notes: string
  /** Recent sign-in timestamps, newest last. */
  logins: string[]
  /** Deactivated members stay on the sheet for the record but cannot sign in. */
  status: MemberStatus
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

/** Mirror a member change into the Lister database (members). Lazy import keeps supabase-js out of
 *  anything that only needs this file's types; syncMember never throws. */
async function mirror(email: string, patch: import('./lister-db').MemberPatch, create = false): Promise<void> {
  const { syncMember } = await import('./lister-db')
  await syncMember(email, patch, create)
}

// ── Simple in-process cache ──────────────────────────────────────────────────

let _cache: SheetUser[] | null = null
let _cacheTs = 0
let _readTs = 0 // last time the sheet itself was read; a change made here does not move it
const CACHE_TTL = 3 * 60 * 1000 // 3 min
const STALE_MAX = 15 * 60 * 1000 // how long the last list may stand in while Sheets is failing

/** Expires the list but keeps it, for when the next read fails (getMembersForSession). */
function invalidateCache() { _cacheTs = 0 }

/** The kept list must not bring back someone removed or deactivated here. */
function patchCache(email: string, patch: Partial<SheetUser> | null) {
  const who = email.trim().toLowerCase()
  if (_cache) _cache = patch ? _cache.map(u => (u.email === who ? { ...u, ...patch } : u)) : _cache.filter(u => u.email !== who)
  invalidateCache()
}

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
      range: `${AUTH_USERS_TAB}!A1:L1`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [HEADER] },
    })
    return true // newly created
  }
  // An older sheet has six columns; write the full header so the new ones are labelled.
  await client.sheets.spreadsheets.values.update({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A1:L1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [HEADER] },
  })
  return false
}

/** Every row number (1-based, header is row 1) for an address: two adds at once can leave two rows. */
async function rowsOf(client: NonNullable<Awaited<ReturnType<typeof getSheetsClient>>>, email: string): Promise<number[]> {
  const res = await client.sheets.spreadsheets.values.get({ spreadsheetId: client.sheetId, range: `${AUTH_USERS_TAB}!A:A` })
  const rows: string[][] = (res.data.values ?? []) as string[][]
  const who = email.trim().toLowerCase()
  return rows.flatMap((r, i) => (i > 0 && r[0]?.trim().toLowerCase() === who ? [i + 1] : []))
}

async function writeCell(client: NonNullable<Awaited<ReturnType<typeof getSheetsClient>>>, row: number, col: number, value: string) {
  const letter = String.fromCharCode(65 + col)
  await client.sheets.spreadsheets.values.update({
    spreadsheetId: client.sheetId, range: `${AUTH_USERS_TAB}!${letter}${row}`,
    valueInputOption: 'USER_ENTERED', requestBody: { values: [[sheetText(value)]] },
  })
}

/** Writes one column on every row for the address; false when there is none. */
async function writeAll(email: string, col: number, value: string): Promise<boolean> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')
  const rows = await rowsOf(client, email)
  for (const row of rows) await writeCell(client, row, col, value)
  return rows.length > 0
}

// ── Public API ───────────────────────────────────────────────────────────────

/** For the per-request session check: if a refresh fails (Sheets quota, outage) the last list read stands in for 15 minutes. */
export async function getMembersForSession(): Promise<SheetUser[]> {
  // Not for ever: someone removed elsewhere must lose access even if Sheets stays down.
  try { return await getAuthUsers() } catch (e) { if (_cache && Date.now() - _readTs < STALE_MAX) return _cache; throw e }
}

/** Skips the cache: for a change that must not overwrite someone added in the last few minutes elsewhere. */
export async function getFreshAuthUsers(): Promise<SheetUser[]> {
  invalidateCache()
  return getAuthUsers()
}

export async function getAuthUsers(): Promise<SheetUser[]> {
  if (_cache && Date.now() - _cacheTs < CACHE_TTL) return _cache

  const client = await getSheetsClient()
  if (!client) return []

  await ensureTab(client)

  const res = await client.sheets.spreadsheets.values.get({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A:L`,
  })
  const rows: string[][] = (res.data.values ?? []) as string[][]

  // Skip header row
  const users: SheetUser[] = rows
    .slice(1)
    .filter(r => r[COLS.email])
    .map((r, i) => ({
      email:     (r[COLS.email] ?? '').trim().toLowerCase(),
      name:      r[COLS.name]       ?? '',
      role:      (r[COLS.role]      ?? 'uploader') as UserRole,
      password:  r[COLS.password]   ?? '',
      position:  Number(r[COLS.position]) || i + 1,
      addedAt:   r[COLS.added_at]   ?? '',
      invitedBy: r[COLS.invited_by] ?? '',
      lastLogin: r[COLS.last_login] ?? '',
      picture:   r[COLS.picture]    ?? '',
      notes:     r[COLS.notes]      ?? '',
      logins:    (r[COLS.logins] ?? '').split(',').map(s => s.trim()).filter(Boolean),
      status:    (r[COLS.status] === 'deactivated' ? 'deactivated' : 'active') as MemberStatus,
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
  _cacheTs = _readTs = Date.now()
  return users
}

async function seedFromEnv(client: Awaited<ReturnType<typeof getSheetsClient>>, users: { email: string; name: string; role: string; password: string }[]) {
  if (!client) return
  const rows = users.map((u, i) => [u.email, u.name, u.role, u.password, String(i + 1), new Date().toISOString()])
  await client.sheets.spreadsheets.values.append({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: rows.map(r => r.map(sheetText)) },
  })
}

export async function addAuthUser(user: { email: string; name: string; role: UserRole; invitedBy?: string; notes?: string; status?: MemberStatus }): Promise<void> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')

  await ensureTab(client)
  const existing = await getAuthUsers()
  const position = (existing.length > 0 ? Math.max(...existing.map(u => u.position)) : 0) + 1
  // No password: the member signs in with Google, and the sheet only says they are allowed to.
  const newRow   = [user.email.trim().toLowerCase(), user.name, user.role, '', String(position), new Date().toISOString(),
                    user.invitedBy ?? '', '', '', user.notes ?? '', '', user.status ?? 'active']

  await client.sheets.spreadsheets.values.append({
    spreadsheetId: client.sheetId,
    range: `${AUTH_USERS_TAB}!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [newRow.map(sheetText)] },
  })
  invalidateCache()
  await mirror(user.email, { name: user.name, role: user.role, status: user.status ?? 'active', notes: user.notes || null, invited_by_email: user.invitedBy || undefined }, true)
}

export async function removeAuthUser(email: string): Promise<void> {
  const client = await getSheetsClient()
  if (!client) throw new Error('Google Sheets not configured')

  const found = await rowsOf(client, email)
  if (!found.length) return

  // Get the actual sheet gid to delete the row
  const meta = await client.sheets.spreadsheets.get({ spreadsheetId: client.sheetId, fields: 'sheets.properties' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sheet = (meta.data.sheets ?? []).find((s: any) => s.properties?.title === AUTH_USERS_TAB)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gid = (sheet as any)?.properties?.sheetId ?? 0

  await client.sheets.spreadsheets.batchUpdate({
    spreadsheetId: client.sheetId,
    requestBody: {
      // bottom up, so the rows still to go keep their numbers
      requests: found.reverse().map(n => ({ deleteDimension: { range: { sheetId: gid, dimension: 'ROWS', startIndex: n - 1, endIndex: n } } })),
    },
  })
  patchCache(email, null)
  // The row stays in the database (change history points at it); removal = deactivated there.
  await mirror(email, { status: 'deactivated' })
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
    requestBody: { values: [[sheetText(newPassword)]] },
  })
  invalidateCache()
}

export async function updateAuthUserRole(email: string, role: UserRole): Promise<void> {
  if (!await writeAll(email, COLS.role, role)) return
  patchCache(email, { role })
  await mirror(email, { role })
}

export async function updateAuthUserName(email: string, name: string): Promise<void> {
  if (!await writeAll(email, COLS.name, name)) return
  invalidateCache()
  await mirror(email, { name })
}

/** Record a sign-in. Called after the session cookie is already set, so a sheet hiccup here
 *  never costs anyone their login. */
export async function touchLogin(email: string, picture: string | null): Promise<void> {
  const client = await getSheetsClient()
  if (!client) return
  const [row] = await rowsOf(client, email)
  if (!row) return
  const now = new Date().toISOString()
  const member = (await getAuthUsers()).find(u => u.email === email.toLowerCase())
  const logins = [...(member?.logins ?? []), now].slice(-LOGIN_HISTORY)
  await writeCell(client, row, COLS.last_login, now)
  await writeCell(client, row, COLS.logins, logins.join(','))
  if (picture) await writeCell(client, row, COLS.picture, picture)
  invalidateCache()
  await mirror(email, { last_login_at: now, ...(picture ? { picture_url: picture } : {}) })
}

export async function updateAuthUserNotes(email: string, notes: string): Promise<void> {
  if (!await writeAll(email, COLS.notes, notes)) return
  invalidateCache()
  await mirror(email, { notes: notes || null })
}

export async function updateAuthUserStatus(email: string, status: MemberStatus): Promise<void> {
  if (!await writeAll(email, COLS.status, status)) return
  patchCache(email, { status })
  await mirror(email, { status })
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
