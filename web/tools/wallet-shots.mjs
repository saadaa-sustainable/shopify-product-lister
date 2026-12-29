// Screenshots of every Store credit screen and state from the real page code, with /api/wallet** answered by invented
// fixtures (no Shopify, no database, no real people). Needs `next dev` running and, in web/.env.local, AUTH_SECRET and
// USERS with one test admin, wallet_lead and wallet (password sign-in works because Google is not configured).
//   PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs [CHROME=/path/to/headless-shell] OUT=/tmp/shots node tools/wallet-shots.mjs [http://localhost:3947] [only,names]
import { readFileSync, mkdirSync } from 'node:fs'

const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright')
const BASE = process.argv[2] || 'http://localhost:3947', ONLY = process.argv[3]?.split(',')
const OUT = process.env.OUT || 'wallet-shots'
mkdirSync(OUT, { recursive: true })
const USERS = JSON.parse(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').match(/^USERS=(.*)$/m)[1])

const iso = (daysAgo, h = 10, m = 12) => { const d = new Date(Date.now() - daysAgo * 864e5); d.setUTCHours(h - 5, m - 30 < 0 ? m + 30 : m - 30, 0, 0); if (daysAgo === 0 && d > new Date()) return new Date(Date.now() - (24 - h) * 6e4).toISOString(); return d.toISOString() }
const ymd = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
const gid = n => `gid://shopify/Customer/${n}`
const LONG = 'Venkatanarasimharajuvaripeta Subrahmanyam Chandrasekharan'
const MAIL = 'venkatanarasimharaju.subrahmanyam.chandrasekharan@example-very-long-domain.co.in'
const people = [
  { id: gid(8200000000001), name: 'Anita Sample', contact: 'anita.sample@example.com | +91 9000000001', email: 'anita.sample@example.com', phone: '+91 9000000001', orders: 4, balance: 220 },
  { id: gid(8200000000002), name: LONG, contact: `${MAIL} | +91 9000000002`, email: MAIL, phone: '+91 9000000002', orders: 128, balance: 123456.5 },
  { id: gid(8200000000003), name: 'Meera Example', contact: 'meera@example.com', email: 'meera@example.com', phone: '', orders: 1, balance: 0 },
]
let id = 500
const L = (p, o) => ({ id: id++, customer_gid: p.id, customer_name: p.name, customer_contact: p.contact, direction: 'credit', kind: 'goodwill', amount: 200, balance_before: 20, balance_after: 220, expires_on: ymd(90), reason: 'Late delivery', order_ref: '#1601204', team_note: null, source: 'lister', actor: 'wallet@example.test', batch_id: null, idempotency_key: `adj:00000000-0000-4000-8000-0000000${id}`, status: 'synced', shopify_txn_gid: `gid://shopify/StoreCreditAccountCreditTransaction/${id}`, error: null, created_at: iso(0), synced_at: iso(0), ...o })
const lines = [
  L(people[0], {}),
  L(people[1], { kind: 'refund', amount: 1899.5, balance_after: 123456.5, expires_on: null, reason: 'Refund for the full order of six items returned after the festive sale, approved over the phone by the floor lead on a very long call', order_ref: '#1588310', actor: 'a.really.long.work.address.for.testing@example.test', team_note: 'Ticket 55821. Customer asked for credit instead of bank refund.' }),
  L(people[0], { status: 'pending', amount: 150, balance_after: null, shopify_txn_gid: null, synced_at: null, created_at: iso(1, 17, 5), order_ref: null, reason: 'Wrong item' }),
  L(people[2], { status: 'failed', amount: 300, balance_after: null, shopify_txn_gid: null, synced_at: null, error: 'Customer account is disabled', created_at: iso(2, 11, 0) }),
  L(people[0], { kind: 'spent', direction: 'debit', amount: 80, balance_after: 20, source: 'shopify', actor: null, reason: '', expires_on: null, created_at: iso(6, 15, 52) }),
  L(people[0], { kind: 'shopify_credit', amount: 100, balance_after: 100, source: 'shopify', actor: null, reason: '', order_ref: null, created_at: iso(30, 15, 52) }),
  L(people[1], { kind: 'expired', direction: 'debit', amount: 50, source: 'shopify', actor: null, reason: '', expires_on: null, order_ref: null, created_at: iso(34) }),
  L(people[1], { kind: 'reverted', amount: 75, source: 'shopify', actor: null, reason: '', order_ref: null, created_at: iso(35) }),
  L(people[2], { kind: 'correction', direction: 'debit', amount: 100, balance_after: 0, reason: 'Given by mistake', expires_on: null, source: 'bulk', actor: 'wallet_lead@example.test', created_at: iso(40) }),
]
const accounts = people.slice(0, 2).map((p, i) => ({ customer_gid: p.id, display_name: p.name, contact_hint: p.contact, balance: p.balance, expiring_30d: i ? 0 : 125, next_expiry_on: ymd(i ? 80 : 12), history_loaded_at: iso(1), last_line_at: iso(i), synced_at: new Date().toISOString() }))
const weeks = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - i * 7); return { week: d.toISOString().slice(0, 10), given: 4000 + i * 200, spent: 2500, net: (i % 4 ? 900 : -600) } })
const overview = { figures: { held: 482350, holders: 1284, expiring_30d: 12400, expiring_customers: 37, given_28d: 38200, spent_28d: 21050, taken_28d: 900, expired_28d: 0, not_synced: 1, weeks }, recent: lines.slice(0, 5), waiting: lines[2], top: [] }

const batch = o => ({ id: 'b1', code: 'IMP-0012', file_name: 'goodwill-december-late-delivery-customers-final-v2.csv', rows_total: 9, rows_ready: 7, rows_to_fix: 2, amount_total: 1600, status: 'checked', rows_done: 0, rows_failed: 0, created_by: 'wallet_lead@example.test', confirmed_by: null, started_at: null, finished_at: null, created_at: iso(0), mode: 'rows', ...o })
const rows = Array.from({ length: 7 }, (_, i) => ({ row_no: i + 2, raw: { phone_or_email: i === 1 ? MAIL : `90000000${10 + i}` }, direction: i === 5 ? 'debit' : 'credit', amount: 200 + i * 10, reason: i === 1 ? lines[1].reason : 'Late delivery', expires_on: i === 5 ? null : ymd(90), display_name: null }))
const problems = [{ row_no: 4, raw: { phone_or_email: '12345' }, problem: 'Not a phone, email or Shopify customer ID', line_id: null }, { row_no: 9, raw: { phone_or_email: MAIL }, problem: 'Above your limit of ₹2,000. Ask an admin to give it.', line_id: null }]
const views = {
  checked: { batch: batch({}), rows, problems, summary: { customers: 7, adds: 6, add_amount: 1400, deducts: 1, deduct_amount: 250 }, repeat: null, dup: null },
  repeat: { batch: batch({}), rows, problems: [], summary: { customers: 7, adds: 7, add_amount: 1600, deducts: 0, deduct_amount: 0 }, repeat: { id: 'b0', code: 'IMP-0011', status: 'done', rows: 7 }, dup: null },
  running: { batch: batch({ status: 'running', rows_done: 3, started_at: new Date(Date.now() - 40000).toISOString() }), rows, problems, summary: { customers: 7, adds: 7, add_amount: 1600, deducts: 0, deduct_amount: 0 }, pending: 0 },
  done: { batch: batch({ status: 'done', rows_done: 5, rows_failed: 1, started_at: iso(0, 9, 40), finished_at: iso(0, 9, 42) }), rows, problems, summary: { customers: 7, adds: 7, add_amount: 1600, deducts: 0, deduct_amount: 0 }, pending: 1, moved: { added: 1200, deducted: 0, wallets: 5 } },
}
const runs = [batch({ status: 'running', rows_done: 3, started_at: iso(0, 9, 40) }), batch({ id: 'b0', code: 'IMP-0011', status: 'done', rows_done: 7, rows_to_fix: 0, started_at: iso(2), finished_at: iso(2, 10, 14) })]
const team = [{ name: 'Pooja Nair', email: 'wallet_lead@example.test', role: 'wallet_lead', status: 'active' }, { name: 'Tara Joshi', email: 'wallet@example.test', role: 'wallet', status: 'active' }, { name: LONG, email: MAIL, role: 'wallet', status: 'deactivated' }]

/** state: per-shot switches for what the API answers. */
function answer(url, body, state) {
  const p = url.searchParams, path = url.pathname
  if (path === '/api/wallet/team') return [200, { members: state.noTeam ? [] : team }]
  if (path === '/api/wallet/bulk') {
    if (body?.action === 'run') return state.run === 'hang' ? null : [200, views.running]
    if (body?.action === 'check') return [200, views[state.sheet || 'checked']]
    return [200, p.get('id') ? views[state.sheet || 'done'] : { batches: state.noRuns ? [] : runs }]
  }
  if (body?.action === 'adjust') {
    if (state.send === 'hang') return null
    if (state.send === 'error') return [500, { error: 'Shopify did not answer in time' }]
    const status = state.send === 'pending' ? 'pending' : state.send === 'failed' ? 'failed' : 'synced'
    return [status === 'failed' ? 422 : 200, { line: { id: 612, status, error: status === 'failed' ? 'Customer account is disabled' : null, balance_after: status === 'synced' ? people[0].balance + body.amount : null, synced_at: status === 'synced' ? new Date().toISOString() : null, created_at: new Date().toISOString() } }]
  }
  if (body) return [200, { account: null, line: lines[2] }]
  switch (p.get('view')) {
    case 'overview': return state.down ? [500, { error: 'wallet_overview: timeout' }] : [200, state.empty ? { ...overview, figures: { ...overview.figures, held: 0, holders: 0, not_synced: 0 }, recent: [], waiting: null } : overview]
    case 'lines': {
      let r = state.empty ? [] : lines
      if (p.get('status')) r = r.filter(l => l.status === p.get('status'))
      if (p.get('q') === 'zzz') r = []
      return [200, { rows: r, total: r.length, page: 0, size: 50 }]
    }
    case 'accounts': return [200, { rows: state.empty ? [] : accounts, total: state.empty ? 0 : 1284, page: 0, size: 50 }]
    case 'search': return state.searchDown ? [500, { error: 'Shopify is not answering' }] : [200, { customers: p.get('q').startsWith('zz') ? [] : people }]
    case 'customer': {
      const c = people.find(x => x.id.endsWith(p.get('id').split('/').pop())) ?? people[0]
      const own = lines.filter(l => l.customer_gid === c.id && !(state.clean && l.status !== 'synced'))
      return [200, { customer: c, account: accounts.find(a => a.customer_gid === c.id) ?? null, lines: { rows: c.balance ? own : [], total: c.balance ? own.length : 0, page: 0, size: 50 } }]
    }
    case 'line': return [200, { line: lines.find(l => l.id === Number(p.get('id'))) ?? lines[0] }]
  }
  return [404, { error: 'no fixture' }]
}

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {})
const cookies = {}
const problemsFound = []
async function signIn(role) {
  if (cookies[role]) return cookies[role]
  const u = USERS.find(x => x.role === role)
  const ctx = await browser.newContext()
  const r = await ctx.request.post(`${BASE}/api/auth/login`, { data: { email: u.email, password: u.password } })
  if (!r.ok()) throw new Error(`sign-in ${role}: ${r.status()}`)
  cookies[role] = await ctx.cookies()
  await ctx.close()
  return cookies[role]
}

async function shot(name, { path = '/wallet', role = 'admin', state = {}, act, widths = [1440, 390], full = true }) {
  if (ONLY && !ONLY.some(o => name.startsWith(o))) return
  for (const w of widths) {
    const h = w < 500 ? 844 : 900
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, isMobile: w < 500 })
    await ctx.addCookies(await signIn(role))
    await ctx.addInitScript(() => localStorage.setItem('lister:rail-pinned', '1'))
    const page = await ctx.newPage()
    const s = { ...state }
    page.on('pageerror', e => problemsFound.push(`${name} ${w}: ${e.message}`))
    await page.route('**/api/wallet**', async route => {
      const req = route.request()
      const a = answer(new URL(req.url()), req.method() === 'GET' ? null : req.postDataJSON(), s)
      if (a) await route.fulfill({ status: a[0], contentType: 'application/json', body: JSON.stringify(a[1]) })
    })
    try {
      await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 90000 })
      await page.waitForTimeout(500)
      if (act) await act(page, w, s)
      await page.waitForTimeout(500)
      // grow the window so the whole scrolling column is in the picture
      const extra = await page.evaluate(() => { const m = document.getElementById('main-content')?.parentElement; return m ? m.scrollHeight - m.clientHeight : 0 })
      if (full && extra > 0) { await page.setViewportSize({ width: w, height: h + extra }); await page.waitForTimeout(300) }
      const wide = await page.evaluate(() => [...document.querySelectorAll('.wl *, .wl-dlg *, .wl-drawer *')].filter(e => {
        const r = e.getBoundingClientRect()
        return r.width > 0 && r.right > innerWidth + 1 && !e.closest('.wl-sheet, .wl-chips, .k-tabs')
      }).slice(0, 3).map(e => `${e.tagName}.${e.className}`))
      if (wide.length) problemsFound.push(`${name} ${w}: wider than the screen: ${wide.join(' | ')}`)
      await page.screenshot({ path: `${OUT}/${name}-${w}.png` })
    } catch (e) { problemsFound.push(`${name} ${w}: ${e.message.split('\n')[0]}`); await page.screenshot({ path: `${OUT}/FAIL-${name}-${w}.png` }).catch(() => {}) }
    await ctx.close()
  }
}

const btn = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first()
const type = async (page, q) => { await page.locator('#wl-cust').fill(q); await page.waitForTimeout(700) }
const anita = '/wallet?customer=8200000000001'
const fill = async (page, { amount = '200', reason = 'Late delivery', order = '#1588310' } = {}) => {
  await page.locator('#wl-amt').fill(amount); await page.locator('#wl-why').fill(reason); await page.getByPlaceholder('#1601204', { exact: true }).fill(order)
}
const review = async page => { await btn(page, 'Review').click(); await page.waitForTimeout(300) }
const confirmGive = async page => { await review(page); await btn(page, /^Give ₹/).click() }
const send = async page => { await fill(page); await confirmGive(page); await btn(page, /^Yes, give/).click(); await page.waitForTimeout(1800) }
const upload = async page => { await page.locator('input[type=file]').setInputFiles({ name: 'sheet.csv', mimeType: 'text/csv', buffer: Buffer.from('phone_or_email,amount,reason\n9000000001,200,Late delivery\n') }); await page.waitForTimeout(800) }

await shot('start-admin', {})
await shot('start-member', { role: 'wallet', widths: [320, 390, 768, 1024, 1440] })
await shot('start-empty', { state: { empty: true }, role: 'wallet_lead' })
await shot('start-error', { state: { down: true }, widths: [1440] })
await shot('search-results', { act: p => type(p, '9000000002') })
await shot('search-nomatch', { act: p => type(p, 'zzzz') })
await shot('search-down', { state: { searchDown: true }, act: p => type(p, 'anita') })
await shot('customer', { path: anita, widths: [320, 390, 768, 1024, 1440] })
await shot('customer-long', { path: '/wallet?customer=8200000000002', role: 'wallet' })
await shot('customer-zero', { path: '/wallet?customer=8200000000003', role: 'wallet' })
await shot('slip-filled', { path: anita, act: p => fill(p) })
await shot('slip-limit', { path: anita, role: 'wallet', act: p => fill(p, { amount: '900' }) })
await shot('slip-duplicate', { path: anita, act: p => fill(p, { order: '#1601204' }) })
await shot('slip-takeback', { path: anita, act: async p => { await p.getByRole('radio', { name: 'Take back' }).click(); await btn(p, 'All ₹220').click(); await btn(p, 'Given by mistake').click() } })
await shot('slip-review', { path: anita, widths: [320, 390, 768, 1024, 1440], act: async p => { await fill(p); await review(p) } })
await shot('slip-confirm', { path: anita, full: false, act: async p => { await fill(p); await confirmGive(p) } })
await shot('result-sending', { path: anita, full: false, state: { send: 'hang' }, act: send })
await shot('result-confirmed', { path: anita, act: send })
await shot('result-unconfirmed', { path: anita, state: { send: 'pending' }, act: send })
await shot('result-refused', { path: anita, state: { send: 'failed' }, act: send })
await shot('result-error', { path: anita, state: { send: 'error' }, act: send })
await shot('line', { path: '/wallet?tab=ledger&line=501', full: false })
await shot('line-pending', { path: '/wallet?tab=ledger&line=502', full: false, role: 'wallet' })
await shot('customers', { path: '/wallet?tab=customers', widths: [390, 768, 1024, 1440] })
await shot('customers-empty', { path: '/wallet?tab=customers', state: { empty: true } })
await shot('history', { path: '/wallet?tab=ledger', widths: [390, 768, 1024, 1440] })
await shot('history-empty', { path: '/wallet?tab=ledger', act: async p => { await p.getByLabel('Search lines').fill('zzz'); await p.waitForTimeout(700) } })
await shot('sheet-upload', { path: '/wallet?tab=bulk', role: 'wallet_lead' })
await shot('sheet-review', { path: '/wallet?tab=bulk', role: 'wallet_lead', widths: [320, 390, 768, 1024, 1440], act: upload })
await shot('sheet-repeat', { path: '/wallet?tab=bulk', state: { sheet: 'repeat' }, act: upload })
await shot('sheet-confirm', { path: '/wallet?tab=bulk', full: false, act: async p => { await upload(p); await btn(p, 'Run 7 lines').click() } })
await shot('sheet-running', { path: '/wallet?tab=bulk', state: { run: 'hang' }, act: async p => { await upload(p); await btn(p, 'Run 7 lines').click(); await btn(p, 'Yes, run it').click() } })
await shot('sheet-done', { path: '/wallet?tab=bulk', act: async p => { await p.locator('.wl-runs tbody tr').nth(1).click(); await p.waitForTimeout(600) } })
await shot('team', { path: '/wallet?tab=team', role: 'wallet_lead' })
await shot('team-add', { path: '/wallet?tab=team', act: async p => { await btn(p, 'Add a person').click() } })
await shot('team-empty', { path: '/wallet?tab=team', state: { noTeam: true } })
await shot('team-remove', { path: '/wallet?tab=team', full: false, act: async p => { await btn(p, 'Remove').click() } })
await shot('member-no-team', { path: '/wallet?tab=team', role: 'wallet', widths: [1440] })

await browser.close()
console.log(problemsFound.length ? problemsFound.join('\n') : 'no page errors, nothing wider than the screen')
