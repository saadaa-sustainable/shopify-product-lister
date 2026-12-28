/** Store sinks and the member list, against a fake Google Sheet (USER_ENTERED behaves like Sheets). */
type Row = string[]
const sheet: { rows: Row[]; log: Row[]; down: boolean } = { rows: [], log: [], down: false }
const enter = (v: string, mode: string) => mode !== 'USER_ENTERED' ? v : v.startsWith("'") ? v.slice(1) : /^[=+\-@]/.test(v) && Number.isNaN(Number(v)) ? '#FORMULA' : v
const tab = (range: string) => (range.startsWith('auth_users') ? sheet.rows : sheet.log)
const up = () => { if (sheet.down) throw new Error('429 quota') }

const fakeSheets = { spreadsheets: {
  get: async () => { up(); return { data: { sheets: [{ properties: { title: 'auth_users', sheetId: 1 } }, { properties: { title: 'change_log', sheetId: 2 } }] } } },
  batchUpdate: async ({ requestBody }: { requestBody: { requests: { deleteDimension?: { range: { startIndex: number; endIndex: number } } }[] } }) => {
    for (const q of requestBody.requests) if (q.deleteDimension) sheet.rows.splice(q.deleteDimension.range.startIndex, q.deleteDimension.range.endIndex - q.deleteDimension.range.startIndex)
    return {}
  },
  values: {
    get: async ({ range }: { range: string }) => { up(); return { data: { values: tab(range).map(r => (range.endsWith('A:A') ? [r[0]] : [...r])) } } },
    append: async ({ range, valueInputOption, requestBody }: { range: string; valueInputOption: string; requestBody: { values: string[][] } }) => {
      for (const r of requestBody.values) tab(range).push(r.map(v => enter(v, valueInputOption)))
      return {}
    },
    update: async ({ range, valueInputOption, requestBody }: { range: string; valueInputOption: string; requestBody: { values: string[][] } }) => {
      const m = range.match(/!([A-Z])(\d+)/)!
      const t = tab(range), row = Number(m[2]) - 1, col = m[1].charCodeAt(0) - 65
      t[row] ??= []
      requestBody.values[0].forEach((v, i) => { t[row][col + i] = enter(v, valueInputOption) })
      return {}
    },
  },
} }
jest.mock('googleapis', () => ({ google: { auth: { GoogleAuth: class {} }, sheets: () => fakeSheets } }))
jest.mock('@/lib/lister-db', () => ({ syncMember: jest.fn(), recordChange: jest.fn(), changeArea: () => 'users', changeTarget: () => ({}) }))

const HOSTILE = '=HYPERLINK("http://evil.test","x")'
const HEAD = ['email', 'name', 'role', 'password', 'position', 'added_at', 'invited_by', 'last_login', 'picture', 'notes', 'logins', 'status']
const row = (email: string, role = 'wallet', status = 'active', name = 'N') => [email, name, role, '', '1', '2026-12-01T00:00:00.000Z', '', '', '', '', '', status]
const env = { ...process.env }
let store: typeof import('../user-store')

beforeEach(() => {
  jest.resetModules()
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 = Buffer.from('{}').toString('base64')
  process.env.GOOGLE_SHEET_ID = 'sheet'
  delete process.env.USERS
  sheet.rows = [HEAD, row('a@saadaa.in')]
  sheet.log = []
  sheet.down = false
  store = require('../user-store')
})
afterAll(() => { process.env = env })

describe('the sheet never gets a formula', () => {
  it('stores a hostile name and note as text, and reads them back unchanged', async () => {
    await store.addAuthUser({ email: 'n@saadaa.in', name: HOSTILE, role: 'wallet', notes: '+1', invitedBy: 'a@saadaa.in' })
    await store.updateAuthUserName('a@saadaa.in', '@SUM(1)')
    const users = await store.getFreshAuthUsers()
    expect(users.find(u => u.email === 'n@saadaa.in')).toMatchObject({ name: HOSTILE, notes: '+1', status: 'active', position: 2 })
    expect(users.find(u => u.email === 'a@saadaa.in')!.name).toBe('@SUM(1)')
  })
  it('does the same in the change log', async () => {
    const { logChange } = require('../change-log')
    await logChange(HOSTILE, 'wallet_lead', 'Member invited', `${HOSTILE} (n@saadaa.in)`)
    const written = sheet.log.at(-1)!
    expect(written[1]).toBe(HOSTILE)
    expect(written[4]).toBe(`${HOSTILE} (n@saadaa.in)`)
  })
})

describe('every row for an address', () => {
  beforeEach(() => { sheet.rows = [HEAD, row('b@saadaa.in'), row('a@saadaa.in'), row('c@saadaa.in'), row(' A@saadaa.in ')] })
  const emails = () => sheet.rows.slice(1).map(r => r[0].trim().toLowerCase())

  it('is removed', async () => {
    await store.removeAuthUser('a@saadaa.in')
    expect(emails()).toEqual(['b@saadaa.in', 'c@saadaa.in'])
  })
  it('is deactivated and re-roled', async () => {
    await store.updateAuthUserStatus('a@saadaa.in', 'deactivated')
    await store.updateAuthUserRole('a@saadaa.in', 'uploader')
    expect(sheet.rows.slice(1).map(r => [r[2], r[11]])).toEqual([['wallet', 'active'], ['uploader', 'deactivated'], ['wallet', 'active'], ['uploader', 'deactivated']])
  })
})

describe('when Sheets fails', () => {
  it('keeps the last list after an invalidation (a sign-in or a team change)', async () => {
    await store.getAuthUsers()
    await store.updateAuthUserNotes('a@saadaa.in', 'x') // invalidates
    sheet.down = true
    expect((await store.getMembersForSession()).map(u => u.email)).toEqual(['a@saadaa.in'])
  })
  it('still reads the sheet again after an invalidation', async () => {
    await store.getAuthUsers()
    sheet.rows.push(row('n@saadaa.in'))
    expect((await store.getFreshAuthUsers()).map(u => u.email)).toContain('n@saadaa.in')
  })
  it('the kept list does not bring back someone removed or deactivated here', async () => {
    sheet.rows = [HEAD, row('a@saadaa.in'), row('b@saadaa.in')]
    await store.getAuthUsers()
    await store.removeAuthUser('a@saadaa.in')
    await store.updateAuthUserStatus('b@saadaa.in', 'deactivated')
    sheet.down = true
    expect((await store.getMembersForSession()).map(u => [u.email, u.status])).toEqual([['b@saadaa.in', 'deactivated']])
  })
  it('stops serving the kept list 15 minutes after the last good read', async () => {
    await store.getAuthUsers()
    sheet.down = true
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now')
    try {
      clock.mockReturnValue(now + 14 * 60_000)
      expect((await store.getMembersForSession()).length).toBeGreaterThan(0)
      clock.mockReturnValue(now + 16 * 60_000)
      await expect(store.getMembersForSession()).rejects.toThrow('429')
    } finally { clock.mockRestore() }
  })
  it('a change made here does not restart those 15 minutes', async () => {
    sheet.rows = [HEAD, row('a@saadaa.in'), row('b@saadaa.in')]
    await store.getAuthUsers()
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now')
    try {
      clock.mockReturnValue(now + 10 * 60_000)
      await store.updateAuthUserStatus('b@saadaa.in', 'deactivated')
      sheet.down = true
      clock.mockReturnValue(now + 16 * 60_000)
      await expect(store.getMembersForSession()).rejects.toThrow('429')
    } finally { clock.mockRestore() }
  })
  it('fails closed when no list was ever read', async () => {
    sheet.down = true
    await expect(store.getMembersForSession()).rejects.toThrow('429')
  })
})

describe('sheetText', () => {
  const { sheetText } = jest.requireActual('../safe-text') as typeof import('../safe-text')
  it('keeps a leading apostrophe, which Sheets would otherwise swallow', () => {
    expect(enter(sheetText("'w@saadaa.in"), 'USER_ENTERED')).toBe("'w@saadaa.in")
    expect(enter(sheetText('=1+1'), 'USER_ENTERED')).toBe('=1+1')
    expect(sheetText('Neha')).toBe('Neha')
  })
})
