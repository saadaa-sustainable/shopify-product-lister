/** Wallet (Shopify store credit) — the pure rules: kinds, expiry defaults, form and sheet checks, how a Shopify
 *  transaction becomes a ledger line, and the expiry summary. No I/O here; lib/wallet.ts does the Shopify and
 *  database work. Spec: canvas https://claude.ai/artifact/VoEivYEFJd5Pu1sEABJqDn (boards Adjust, Bulk, Schema). */

export type Direction = 'credit' | 'debit'
export type ListerKind = 'goodwill' | 'refund' | 'promotion' | 'compensation' | 'other' | 'correction' | 'refund_reversal' | 'chargeback'
export type ShopifyKind = 'shopify_credit' | 'spent' | 'expired' | 'reverted'
export type Kind = ListerKind | ShopifyKind

export const CREDIT_KINDS: { id: ListerKind; label: string; expiryDays: number | null }[] = [
  { id: 'goodwill', label: 'Goodwill', expiryDays: 90 },
  { id: 'refund', label: 'Refund to wallet', expiryDays: null },
  { id: 'promotion', label: 'Promotion', expiryDays: 30 },
  { id: 'compensation', label: 'Compensation', expiryDays: 90 },
  { id: 'other', label: 'Other', expiryDays: null },
]
export const DEBIT_KINDS: { id: ListerKind; label: string }[] = [
  { id: 'correction', label: 'Correction' },
  { id: 'refund_reversal', label: 'Refund reversal' },
  { id: 'chargeback', label: 'Chargeback' },
  { id: 'other', label: 'Other' },
]
export const KIND_LABEL: Record<Kind, string> = {
  goodwill: 'Goodwill', refund: 'Refund to wallet', promotion: 'Promotion', compensation: 'Compensation', other: 'Other',
  correction: 'Correction', refund_reversal: 'Refund reversal', chargeback: 'Chargeback',
  shopify_credit: 'Added in Shopify', spent: 'Spent at checkout', expired: 'Expired', reverted: 'Payment reverted',
}
/** These kinds point at an order, so the order number is required. */
export const NEEDS_ORDER: ReadonlySet<ListerKind> = new Set(['refund', 'refund_reversal', 'chargeback'])

/** One line can move at most this much (a typo guard: ₹50,000 is ~25 orders). */
export const MAX_LINE = 50_000

// ── Who may do what (roles wallet = "Store credit", wallet_lead = "Store credit lead") ─────────────

/** The most one credit or deduct (form or sheet row) may move, by role. A role not listed moves nothing. */
export const WALLET_LIMIT: Record<string, number> = { admin: MAX_LINE, wallet_lead: 2_000, wallet: 500 }
export const walletLimit = (role: string) => WALLET_LIMIT[role] ?? 0
export function limitError(role: string, amount: number): string | null {
  const max = walletLimit(role)
  if (amount <= max) return null
  if (role === 'admin') return `One line can move at most ₹${max.toLocaleString('en-IN')}`
  return `Above your limit of ₹${max.toLocaleString('en-IN')}. Ask ${role === 'wallet' ? 'a store credit lead or an admin' : 'an admin'} to give it.`
}

export const STORE_CREDIT_ROLES = ['wallet', 'wallet_lead']
export const canUseWallet = (role: string) => role === 'admin' || STORE_CREDIT_ROLES.includes(role)
/** Bulk sheets and the Team tab. */
export const isWalletManager = (role: string) => role === 'admin' || role === 'wallet_lead'
/** "Send again" on a line: a team member only on one they created. */
export const maySendAgain = (role: string, email: string, actor: string | null | undefined) =>
  isWalletManager(role) || (role === 'wallet' && !!actor && actor === email)

/** Roles that open one tool and nothing else. The first path is where they land. */
export const ONE_TOOL_ROLES: Record<string, string[]> = {
  wallet: ['/wallet', '/api/wallet'],
  wallet_lead: ['/wallet', '/api/wallet'],
  performance: ['/ad-links', '/api/ad-links'],
}

/** The proxy's allow list. A one-tool role opens its tool and sign-out, nothing else, so a page or API added
 *  later is closed to it. Sign-in routes and /brand are public in the proxy, _next is outside its matcher. */
export function pathOpenToRole(role: string, pathname: string): boolean {
  const open = ONE_TOOL_ROLES[role]
  if (!open) return true // the other roles keep their own route rules
  return pathname === '/api/auth/logout' || open.some(p => pathname === p || pathname.startsWith(`${p}/`))
}

// ── Store credit team (Wallet → Team) ──

export interface TeamPerson { email: string; role: string; status?: string }

/** Why the caller may not add `role` for an address (existing = its member today), or null. */
export function teamAddError(callerRole: string, role: string, existing?: TeamPerson): string | null {
  if (!isWalletManager(callerRole)) return 'Only a store credit lead or an admin can add people'
  if (!STORE_CREDIT_ROLES.includes(role) || (role === 'wallet_lead' && callerRole !== 'admin')) {
    return callerRole === 'admin' ? 'Choose Store credit or Store credit lead' : 'You can only add the Store credit role'
  }
  if (!existing) return null
  if (!STORE_CREDIT_ROLES.includes(existing.role)) return `That address already belongs to a member with the ${existing.role[0]?.toUpperCase()}${existing.role.slice(1)} role. An admin can change it in the User Panel.`
  return existing.status === 'deactivated' ? 'That person is deactivated. An admin can reactivate them in the User Panel.' : 'That address is already on the team'
}

/** Why the caller may not remove this member from the store credit team, or null. */
export function teamRemoveError(caller: TeamPerson, member: TeamPerson): string | null {
  if (!isWalletManager(caller.role)) return 'Only a store credit lead or an admin can remove people'
  if (caller.email === member.email) return 'You cannot remove yourself'
  // removing and adding again would undo an admin's deactivation
  if (caller.role !== 'admin' && member.status === 'deactivated') return 'This person is deactivated. Ask an admin.'
  if (caller.role === 'admin') return STORE_CREDIT_ROLES.includes(member.role) ? null : 'Remove other roles in the User Panel'
  return member.role === 'wallet' ? null : 'You can only remove people with the Store credit role'
}
/** A bulk sheet holds at most this many rows. */
export const MAX_ROWS = 2_00_000 // above JOB_MIN_ROWS (lib/wallet-job) a sheet runs as a Shopify bulk job

const DAY = 86_400_000
/** YYYY-MM-DD in India time. */
export const todayIST = (now = new Date()) => new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)
export const addDays = (ymd: string, days: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)

/** The expiry a credit gets unless the person picks another: refund credit is the customer's money and never expires. */
export function defaultExpiry(kind: ListerKind, today = todayIST()): string | null {
  const d = CREDIT_KINDS.find(k => k.id === kind)?.expiryDays
  return d ? addDays(today, d) : null
}

/** Shopify expiresAt for a YYYY-MM-DD expiry: the end of that day in India. */
export const expiresAtIso = (ymd: string) => new Date(Date.parse(`${ymd}T23:59:59+05:30`)).toISOString()

export const money = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100

export interface AdjustInput {
  direction: Direction
  kind: ListerKind
  amount: number
  reason: string
  orderRef: string | null
  teamNote: string | null
  expiresOn: string | null
}

export const ORDER_RE = /^#?\d{4,10}$/
// 500 · 500.50 · 1,000 · 1,00,000 · ₹500. Not 12,50 (a decimal comma), 1e4 or a third decimal.
const AMOUNT_RE = /^(₹\s*)?(\d+|\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})*,\d{3})(\.\d{1,2})?$/

/** A typed or sheet amount as rupees; null = not a plain amount with at most 2 decimals. */
export function parseAmount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? money(v) : null
  const t = String(v ?? '').trim()
  return AMOUNT_RE.test(t) ? money(t.replace(/[₹,\s]/g, '')) : null
}

/** 2027-02-31 parses (it rolls into March), so compare the date with what it parses to. */
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(Date.parse(s)).toISOString().slice(0, 10) === s
export const normOrder = (s: unknown) => {
  const t = String(s ?? '').trim()
  return t ? (t.startsWith('#') ? t : `#${t}`) : null
}

/** Checks one add or deduct (form or sheet row). balance = the live Shopify balance, for the deduct cap. */
export function checkAdjust(raw: Record<string, unknown>, balance: number | null, today = todayIST(), role = 'admin'): { value: AdjustInput } | { error: string } {
  const direction = raw.direction === 'debit' ? 'debit' : raw.direction === 'credit' ? 'credit' : null
  if (!direction) return { error: 'Choose add or deduct' }
  const kinds = direction === 'credit' ? CREDIT_KINDS : DEBIT_KINDS
  const kind = kinds.find(k => k.id === raw.kind)?.id
  if (!kind) return { error: `Type must be one of: ${kinds.map(k => k.label).join(', ')}` }
  const amount = parseAmount(raw.amount)
  if (amount === null && /^[^-]*[1-9]/.test(String(raw.amount ?? ''))) return { error: 'Amount must look like 500 or 500.50' }
  if (amount === null || !(amount > 0)) return { error: 'Amount must be more than ₹0' }
  const over = limitError(role, amount)
  if (over) return { error: over }
  if (direction === 'debit' && balance != null && amount > balance) return { error: `Deduct is more than the balance (₹${balance.toLocaleString('en-IN')})` }
  const reason = String(raw.reason ?? '').trim()
  if (reason.length < 3) return { error: 'Reason is required' }
  if (reason.length > 300) return { error: 'Reason is longer than 300 characters' }
  const orderRef = normOrder(raw.orderRef)
  if (orderRef && !ORDER_RE.test(orderRef)) return { error: 'Order should look like #1601204' }
  if (NEEDS_ORDER.has(kind) && !orderRef) return { error: `${KIND_LABEL[kind]} needs the order number` }
  const teamNote = String(raw.teamNote ?? '').trim().slice(0, 500) || null
  let expiresOn: string | null = null
  if (direction === 'credit' && raw.expiresOn) {
    expiresOn = String(raw.expiresOn).trim()
    if (!isDate(expiresOn)) return { error: 'Expiry must be a date (YYYY-MM-DD)' }
    if (expiresOn <= today) return { error: 'Expiry must be after today' }
  }
  return { value: { direction, kind, amount, reason, orderRef, teamNote, expiresOn } }
}

// ── Bulk sheet ─────────────────────────────────────────────────────────────────────────────────────

export const SHEET_COLUMNS = ['phone_or_email', 'amount', 'type', 'reason', 'order', 'expires_on'] as const

/** Minimal CSV: commas, double-quoted fields with "" escapes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some(x => x.trim())) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some(x => x.trim())) rows.push(row)
  return rows
}

/** Shopify customer ids are 12+ digits; a 0-led or 91-led 12-digit number is a mobile. */
export const isCustomerId = (t: string) => /^[1-9]\d{11,14}$/.test(t) && !/^91[6-9]\d{9}$/.test(t)

/** Who a sheet row is for: a Shopify customer id, an email or a 10-digit Indian mobile. */
export function identify(v: string): { kind: 'id' | 'email' | 'phone'; value: string } | null {
  const t = v.trim()
  if (/^gid:\/\/shopify\/Customer\/\d+$/.test(t)) return { kind: 'id', value: t }
  if (isCustomerId(t)) return { kind: 'id', value: `gid://shopify/Customer/${t}` }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return { kind: 'email', value: t.toLowerCase() }
  const d = t.replace(/[\s()-]/g, '').replace(/^\+?91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '')
  if (/^[6-9]\d{9}$/.test(d)) return { kind: 'phone', value: `+91${d}` }
  return null
}

export interface SheetRow {
  rowNo: number
  raw: Record<string, string>
  who: string | null
  check: 'ready' | 'to_fix'
  problem: string | null
  value: AdjustInput | null
}

/** Reads a sheet into rows with a check each. Customers are matched later, row by row, when the sheet runs. */
export function checkSheet(text: string, today = todayIST(), role = 'admin'): { rows: SheetRow[] } | { error: string } {
  const all = parseCsv(text)
  if (!all.length) return { error: 'The sheet is empty' }
  const head = all[0].map(h => h.trim().toLowerCase())
  const missing = ['phone_or_email', 'amount', 'reason'].filter(c => !head.includes(c))
  if (missing.length) return { error: `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}` }
  const body = all.slice(1)
  if (!body.length) return { error: 'The sheet has no rows under the header' }
  if (body.length > MAX_ROWS) return { error: `At most ${MAX_ROWS.toLocaleString('en-IN')} rows per sheet (this one has ${body.length.toLocaleString('en-IN')})` }
  const seen = new Map<string, number>()
  const rows = body.map((cells, i): SheetRow => {
    const raw = Object.fromEntries(head.map((h, j) => [h, (cells[j] ?? '').trim()]))
    const rowNo = i + 2
    const bad = (problem: string): SheetRow => ({ rowNo, raw, who: null, check: 'to_fix', problem, value: null })
    // an unquoted comma (1,000) shifts every later cell
    if (cells.slice(head.length).length) return bad('More cells than the header: put amounts or text with a comma in quotes')
    const who = identify(raw.phone_or_email ?? '')
    if (!who) return bad('Not a phone, email or Shopify customer ID')
    const type = (raw.type ?? '').toLowerCase()
    const direction = !type || type === 'add' || type === 'credit' ? 'credit' : type === 'deduct' || type === 'debit' ? 'debit' : null
    if (!direction) return bad('Type must be add or deduct')
    if (direction === 'debit' && raw.expires_on) return bad('Only adds can have an expiry')
    // sheet rows have no type column of their own: with an order number an add is a refund to wallet and a
    // deduct a refund reversal; without one, goodwill and correction
    const r = checkAdjust({
      direction, kind: direction === 'credit' ? (raw.order ? 'refund' : 'goodwill') : (raw.order ? 'refund_reversal' : 'correction'),
      amount: raw.amount, reason: raw.reason, orderRef: raw.order, expiresOn: raw.expires_on,
    }, null, today, role)
    if ('error' in r) return bad(r.error.replace('Expiry must be after today', 'Expiry date is in the past'))
    // the same customer + amount + direction twice in one sheet is almost always a paste mistake
    const dup = `${who.value}|${direction}|${r.value.amount}`
    if (seen.has(dup)) return bad(`Same as row ${seen.get(dup)}`)
    seen.set(dup, rowNo)
    return { rowNo, raw, who: who.value, check: 'ready', problem: null, value: r.value }
  })
  return { rows }
}

// ── Shopify transactions → ledger lines ──────────────────────────────────────────────────────────

export interface ShopifyTxn {
  __typename: 'StoreCreditAccountCreditTransaction' | 'StoreCreditAccountDebitTransaction' | 'StoreCreditAccountDebitRevertTransaction' | 'StoreCreditAccountExpirationTransaction'
  id?: string
  amount: { amount: string }
  balanceAfterTransaction: { amount: string }
  createdAt: string
  event: string
  expiresAt?: string | null
  remainingAmount?: { amount: string }
  creditTransaction?: { id: string }
  origin?: { order?: { name: string } | null } | null
}

export interface TxnLine {
  key: string
  txnGid: string | null
  direction: Direction
  /** 'correction' = a debit made by hand (Lister or Shopify admin), not at checkout */
  kind: ShopifyKind | 'correction'
  /** true for a by-hand adjustment (event ADJUSTMENT, no order): the only kind a pending Lister line can be */
  manual: boolean
  amount: number
  balanceAfter: number
  createdAt: string
  expiresOn: string | null
  orderRef: string | null
}

/** One Shopify transaction as a ledger line. Expirations have no id of their own: one per credit, keyed off it. */
export function txnLine(t: ShopifyTxn): TxnLine {
  const amount = Math.abs(money(t.amount.amount))
  const orderRef = t.origin?.order?.name ?? null
  const manual = t.event === 'ADJUSTMENT' && !orderRef
  const base = { amount, balanceAfter: money(t.balanceAfterTransaction.amount), createdAt: t.createdAt, orderRef, expiresOn: null, manual }
  switch (t.__typename) {
    case 'StoreCreditAccountCreditTransaction':
      return { ...base, key: t.id!, txnGid: t.id!, direction: 'credit', kind: 'shopify_credit', expiresOn: t.expiresAt ? todayIST(new Date(t.expiresAt)) : null }
    case 'StoreCreditAccountDebitRevertTransaction':
      return { ...base, key: t.id!, txnGid: t.id!, direction: 'credit', kind: 'reverted', manual: false }
    case 'StoreCreditAccountExpirationTransaction':
      return { ...base, key: `exp:${t.creditTransaction!.id}`, txnGid: null, direction: 'debit', kind: 'expired', manual: false }
    default:
      // a by-hand debit is a correction; anything tied to an order (checkout payment, tax, failed payment) is spent
      return { ...base, key: t.id!, txnGid: t.id!, direction: 'debit', kind: manual ? 'correction' : 'spent' }
  }
}

/** Credit left that expires within 30 days, and the next expiry date, from the credit transactions. */
export function expirySummary(txns: ShopifyTxn[], now = new Date()): { expiring30d: number; nextExpiryOn: string | null } {
  let expiring30d = 0, next: string | null = null
  const limit = now.getTime() + 30 * DAY
  for (const t of txns) {
    if (t.__typename !== 'StoreCreditAccountCreditTransaction' || !t.expiresAt) continue
    const left = money(t.remainingAmount?.amount), at = Date.parse(t.expiresAt)
    if (left <= 0 || at <= now.getTime()) continue
    if (at <= limit) expiring30d += left
    if (!next || t.expiresAt < next) next = t.expiresAt
  }
  return { expiring30d: money(expiring30d), nextExpiryOn: next ? todayIST(new Date(next)) : null }
}

/** How long after a send attempt Shopify's transaction can still be that attempt's. */
const MATCH_WINDOW = 5 * 60_000
export interface PendingLine { id: number; direction: Direction; amount: number; createdAt: string
  /** last "send again" (wallet_lines.synced_at while pending) */ sentAt?: string | null
  /** bulk job lines: Shopify may move them any time until the job is closed */ until?: number }

/** A Lister line still pending is matched to the first Shopify transaction not yet in the ledger with the same
 *  direction and amount, made within a few minutes of a send attempt (a minute of clock slack before it): the write
 *  went through but our record of it did not. Only by-hand adjustments qualify: a shopper's checkout payment or an order refund of the same amount
 *  must never settle a pending deduct or add (Vercel Security Review, PR #104). Returns lineId → transaction. */
export function matchPending(pending: PendingLine[], unclaimed: TxnLine[]): Map<number, TxnLine> {
  const out = new Map<number, TxnLine>(), used = new Set<string>()
  const oldest = [...pending].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  // two passes: every line first gets its own few minutes, then job lines their long window over what is left
  for (const long of [false, true]) for (const p of oldest) {
    if (out.has(p.id) || (long && !p.until)) continue
    const inWindow = (at: number) => [p.createdAt, p.sentAt].some(s => {
      if (!s) return false
      const from = Date.parse(s)
      return at >= from - 60_000 && at <= Math.max(from + MATCH_WINDOW, long ? p.until! : 0)
    })
    const t = unclaimed.find(u => !used.has(u.key) && u.txnGid && u.direction === p.direction && u.amount === p.amount
      && u.manual && (u.kind === 'shopify_credit' || u.kind === 'correction') && inWindow(Date.parse(u.createdAt)))
    if (t) { used.add(t.key); out.set(p.id, t) }
  }
  return out
}

// ── Sending again, request keys ──────────────────────────────────────────────────────────────────

/** Longer than any request that could still be sending the line (the longest route runs 300 s). */
export const SEND_AGAIN_AFTER_MS = 10 * 60_000
export function canSendAgain(l: { status: string; source: string; created_at: string; synced_at?: string | null; held?: boolean }, now = Date.now()): boolean {
  return l.status === 'pending' && l.source !== 'shopify' && !l.held && now - Date.parse(l.synced_at ?? l.created_at) >= SEND_AGAIN_AFTER_MS
}

export interface AdjustForm { customerId: string; direction: Direction; kind: ListerKind; amount: number; reason: string; orderRef: string | null
  /** the expiry choice as picked, not the date it works out to */ exp: 'never' | '30' | '90' | '180' | 'date'; expDate: string }

/** The add/deduct form's request: the same choices keep the key and the expiry date first sent (a retry, even after
 *  midnight), any change makes a new one. */
export function adjustRequest(prev: { sig: string; key: string; expiresOn: string | null } | null, f: AdjustForm, today: string, make: () => string): { sig: string; key: string; expiresOn: string | null } {
  const exp = f.direction === 'credit' ? f.exp : 'never'
  const sig = JSON.stringify([f.customerId, f.direction, f.kind, f.amount, f.reason.trim(), normOrder(f.orderRef), exp, exp === 'date' ? f.expDate : ''])
  if (prev?.sig === sig) return prev
  return { sig, key: make(), expiresOn: exp === 'never' ? null : exp === 'date' ? f.expDate || null : addDays(today, Number(exp)) }
}

/** The headline of a finished sheet: what really moved. */
export function finishedHeadline(m: { added: number; deducted: number; wallets: number }, pending: number): string {
  if (!m.wallets) return pending ? 'Nothing confirmed yet' : 'No money moved'
  const inr = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
  const n = `${m.wallets.toLocaleString('en-IN')} wallet${m.wallets === 1 ? '' : 's'}`
  return m.added && m.deducted ? `${inr(m.added)} in, ${inr(m.deducted)} out across ${n}` : m.deducted ? `${inr(m.deducted)} taken from ${n}` : `${inr(m.added)} is in ${n}`
}

// ── Display ──────────────────────────────────────────────────────────────────────────────────────

/** "Anita S" — never the full surname in our tables. */
export const shortName = (first?: string | null, last?: string | null, fallback = 'Customer') =>
  [first?.trim(), last?.trim()?.[0]].filter(Boolean).join(' ') || fallback

/** "+91 9876543412" for Indian numbers (10 digits, or with 91 / 0 in front); anything else as typed. */
export function fmtPhone(phone?: string | null): string {
  const all = phone?.replace(/\D/g, '') ?? ''
  const d = all.length === 12 && all.startsWith('91') ? all.slice(2) : all.length === 10 || (all.length === 11 && all.startsWith('0')) ? all.slice(-10) : ''
  return d ? `+91 ${d}` : phone?.trim() ?? ''
}

/** "anita.sharma@gmail.com | +91 9876543412": shown in full (admin-only screens; owner asked for no masking, 14 Dec 2026). */
export function contactHint(email?: string | null, phone?: string | null): string {
  return [email?.includes('@') ? email.trim() : '', fmtPhone(phone)].filter(Boolean).join(' | ')
}

export const lineCode = (id: number | string) => `WL-${id}`

// ── Shopify customer page history (customer metafield lister.store_credit_log) ───────────────────

export const HISTORY_NS = 'lister'
export const HISTORY_KEY = 'store_credit_log'
export const HISTORY_MAX = 40

const istDay = (iso: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso)).replace('Sept', 'Sep')
const istTime = (iso: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso)).toLowerCase()
const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

/** One line on the Shopify customer page: "14 Dec 2026, 5:21 pm · +₹200 Goodwill · Late delivery · Note: called her · Order #1601204 · Expires 14 Mar 2027 · Balance ₹401 · WL-12 · by devesh@saadaa.in" */
export function historyLine(l: { id: number | string; direction: Direction; kind: string; amount: number; reason?: string | null; team_note?: string | null; order_ref?: string | null; expires_on?: string | null; balance_after?: number | null; actor?: string | null; synced_at?: string | null; created_at: string }): string {
  return [
    `${istDay(l.synced_at ?? l.created_at)}, ${istTime(l.synced_at ?? l.created_at)}`,
    `${l.direction === 'credit' ? '+' : '−'}${rupees(Number(l.amount))} ${KIND_LABEL[l.kind as Kind] ?? l.kind}`,
    l.reason?.trim() || '',
    l.team_note?.trim() ? `Note: ${l.team_note.trim()}` : '',
    l.order_ref ? `Order ${l.order_ref}` : '',
    l.direction === 'credit' && l.expires_on ? `Expires ${istDay(l.expires_on)}` : '',
    l.balance_after !== null && l.balance_after !== undefined ? `Balance ${rupees(Number(l.balance_after))}` : '',
    lineCode(l.id),
    l.actor ? `by ${l.actor}` : '',
  ].filter(Boolean).join(' · ').replace(/\s*\n\s*/g, ' ')
}

/** New line on top, the same WL code never twice, at most HISTORY_MAX lines. */
export function mergeHistory(existing: string | null | undefined, line: string, max = HISTORY_MAX): string {
  const code = line.match(/ · (WL-\d+)(?: · |$)/)?.[1]
  const old = (existing ?? '').split('\n').map(s => s.trim()).filter(s => s && !(code && new RegExp(` · ${code}( · |$)`).test(s)))
  return [line, ...old].slice(0, max).join('\n')
}

/** A bulk-job sheet whose pending lines must not be sent again yet: still running, or stopped less than 24 h ago
 *  (a Shopify bulk operation may run up to 24 h after it started). */
export const jobHolds = (b: { status: string; finished_at: string | null }, now = Date.now()) =>
  b.status === 'running' || b.status === 'checked' || !b.finished_at || now - Date.parse(b.finished_at) < 24 * 3600_000
