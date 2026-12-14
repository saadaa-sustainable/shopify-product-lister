import {
  checkAdjust, checkSheet, contactHint, historyLine, mergeHistory, defaultExpiry, expiresAtIso, expirySummary, identify, matchPending, parseCsv, txnLine, type ShopifyTxn,
} from '../wallet-rules'

const T = '2026-12-14'

describe('defaultExpiry', () => {
  it('follows the type: refund never, promotion 30 days, goodwill 90', () => {
    expect(defaultExpiry('refund', T)).toBeNull()
    expect(defaultExpiry('other', T)).toBeNull()
    expect(defaultExpiry('promotion', T)).toBe('2027-01-13')
    expect(defaultExpiry('goodwill', T)).toBe('2027-03-14')
  })
  it('ends the expiry day in India time', () => {
    expect(expiresAtIso('2027-03-14')).toBe('2027-03-14T18:29:59.000Z')
  })
})

describe('checkAdjust', () => {
  const ok = { direction: 'credit', kind: 'goodwill', amount: 500, reason: 'Late delivery' }
  it('accepts a plain add and normalises the order number', () => {
    const r = checkAdjust({ ...ok, orderRef: '1601204' }, 0, T)
    expect(r).toEqual({ value: expect.objectContaining({ amount: 500, orderRef: '#1601204', expiresOn: null }) })
  })
  it('caps a deduct at the balance', () => {
    expect(checkAdjust({ ...ok, direction: 'debit', kind: 'correction', amount: 800 }, 750, T)).toEqual({ error: expect.stringContaining('more than the balance') })
    expect('value' in checkAdjust({ ...ok, direction: 'debit', kind: 'correction', amount: 750 }, 750, T)).toBe(true)
  })
  it('needs a reason, an order for refunds, and a future expiry', () => {
    expect(checkAdjust({ ...ok, reason: ' ' }, 0, T)).toEqual({ error: 'Reason is required' })
    expect(checkAdjust({ ...ok, kind: 'refund' }, 0, T)).toEqual({ error: 'Refund to wallet needs the order number' })
    expect(checkAdjust({ ...ok, expiresOn: T }, 0, T)).toEqual({ error: 'Expiry must be after today' })
    expect(checkAdjust({ ...ok, amount: 0 }, 0, T)).toEqual({ error: 'Amount must be more than ₹0' })
    expect(checkAdjust({ ...ok, amount: 60_000 }, 0, T)).toEqual({ error: expect.stringContaining('at most') })
  })
  it('refuses kinds of the other direction and drops expiry on deducts', () => {
    expect('error' in checkAdjust({ ...ok, kind: 'correction' }, 0, T)).toBe(true)
    const r = checkAdjust({ ...ok, direction: 'debit', kind: 'other', expiresOn: '2027-01-01' }, 900, T)
    expect('value' in r && r.value.expiresOn).toBeNull()
  })
})

describe('sheet', () => {
  it('parses quoted CSV with commas and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']])
  })
  it('identifies phones, emails and customer ids', () => {
    expect(identify('+91 98765 43210')).toEqual({ kind: 'phone', value: '+919876543210' })
    expect(identify('09876543210')).toEqual({ kind: 'phone', value: '+919876543210' })
    expect(identify('Anita@Gmail.com')).toEqual({ kind: 'email', value: 'anita@gmail.com' })
    expect(identify('7012345678901')).toEqual({ kind: 'id', value: 'gid://shopify/Customer/7012345678901' })
    expect(identify('12345')).toBeNull()
  })
  it('checks every row and names what to fix', () => {
    const csv = [
      'phone_or_email,amount,type,reason,order,expires_on',
      '9876543210,500,,Late delivery,#1601204,',
      'anita@gmail.com,250,add,Goodwill,,2027-03-01',
      'bad,100,,x y z,,',
      '9876543210,500,,Late delivery again,,',
      '9123456789,100,deduct,Correction,,2027-01-01',
      '9123456780,100,add,Old promo,,2026-12-01',
    ].join('\n')
    const r = checkSheet(csv, T)
    if ('error' in r) throw new Error(r.error)
    expect(r.rows.map(x => x.check)).toEqual(['ready', 'ready', 'to_fix', 'to_fix', 'to_fix', 'to_fix'])
    expect(r.rows[0].value).toEqual(expect.objectContaining({ kind: 'refund', orderRef: '#1601204', expiresOn: null }))
    expect(r.rows[1].value).toEqual(expect.objectContaining({ kind: 'goodwill', expiresOn: '2027-03-01' }))
    expect(r.rows.slice(2).map(x => x.problem)).toEqual([
      'Not a phone, email or Shopify customer ID', 'Same as row 2', 'Only adds can have an expiry', 'Expiry date is in the past',
    ])
  })
  it('refuses a sheet without the needed columns', () => {
    expect(checkSheet('email,amount\nx,1', T)).toEqual({ error: 'Missing columns: phone_or_email, reason' })
  })
})

const credit = (id: string, amt: string, at: string, expiresAt: string | null, left = amt): ShopifyTxn => ({
  __typename: 'StoreCreditAccountCreditTransaction', id, amount: { amount: amt }, balanceAfterTransaction: { amount: amt }, createdAt: at, event: 'ADJUSTMENT', expiresAt, remainingAmount: { amount: left },
})

describe('Shopify transactions', () => {
  it('turns each kind into a ledger line; expiry keyed off its credit', () => {
    expect(txnLine(credit('gid://c/1', '500.0', '2026-12-01T10:00:00Z', '2027-03-14T18:29:59Z'))).toEqual(expect.objectContaining({ direction: 'credit', kind: 'shopify_credit', amount: 500, expiresOn: '2027-03-14' }))
    expect(txnLine({ __typename: 'StoreCreditAccountDebitTransaction', id: 'gid://d/1', amount: { amount: '-200.0' }, balanceAfterTransaction: { amount: '300.0' }, createdAt: 'x', event: 'ORDER_PAYMENT', origin: { order: { name: '#1601' } } }))
      .toEqual(expect.objectContaining({ direction: 'debit', kind: 'spent', amount: 200, orderRef: '#1601' }))
    expect(txnLine({ __typename: 'StoreCreditAccountExpirationTransaction', amount: { amount: '-100.0' }, balanceAfterTransaction: { amount: '0' }, createdAt: 'x', event: 'ADJUSTMENT', creditTransaction: { id: 'gid://c/1' } }))
      .toEqual(expect.objectContaining({ key: 'exp:gid://c/1', txnGid: null, kind: 'expired' }))
  })
  it('calls a by-hand debit a correction and an order debit spent', () => {
    const d = (event: string, order: string | null) => txnLine({ __typename: 'StoreCreditAccountDebitTransaction', id: 'gid://d/' + event, amount: { amount: '-500' }, balanceAfterTransaction: { amount: '0' }, createdAt: 'x', event, origin: order ? { order: { name: order } } : null })
    expect(d('ADJUSTMENT', null)).toEqual(expect.objectContaining({ kind: 'correction', manual: true }))
    expect(d('ORDER_PAYMENT', '#1601')).toEqual(expect.objectContaining({ kind: 'spent', manual: false }))
  })
  it('never settles a pending deduct or add with a checkout payment or order refund of the same amount', () => {
    const at = '2026-12-14T10:01:00Z'
    const pay = txnLine({ __typename: 'StoreCreditAccountDebitTransaction', id: 'pay', amount: { amount: '-500' }, balanceAfterTransaction: { amount: '0' }, createdAt: at, event: 'ORDER_PAYMENT', origin: { order: { name: '#1601' } } })
    const refund = txnLine({ ...credit('ref', '500', at, null), event: 'ORDER_REFUND', origin: { order: { name: '#1602' } } })
    const pending = [{ id: 1, direction: 'debit' as const, amount: 500, createdAt: '2026-12-14T10:00:00Z' }, { id: 2, direction: 'credit' as const, amount: 500, createdAt: '2026-12-14T10:00:00Z' }]
    expect(matchPending(pending, [pay, refund]).size).toBe(0)
    const byHand = txnLine({ __typename: 'StoreCreditAccountDebitTransaction', id: 'adj', amount: { amount: '-500' }, balanceAfterTransaction: { amount: '0' }, createdAt: at, event: 'ADJUSTMENT' })
    expect(matchPending(pending, [pay, byHand]).get(1)?.key).toBe('adj')
  })
  it('sums what expires in 30 days from what is left on each credit', () => {
    const now = new Date('2026-12-14T00:00:00Z')
    const s = expirySummary([
      credit('a', '500', 'x', '2026-12-20T00:00:00Z', '300'),
      credit('b', '200', 'x', '2027-03-01T00:00:00Z'),
      credit('c', '100', 'x', '2026-12-10T00:00:00Z'),          // already expired
      credit('d', '100', 'x', '2026-12-25T00:00:00Z', '0'),     // spent
      credit('e', '100', 'x', null),
    ], now)
    expect(s).toEqual({ expiring30d: 300, nextExpiryOn: '2026-12-20' })
  })
  it('links a pending line to the matching unclaimed transaction only once', () => {
    const lines = [txnLine(credit('t1', '500', '2026-12-14T10:00:30Z', null)), txnLine(credit('t2', '500', '2026-12-14T09:00:00Z', null))]
    const m = matchPending([
      { id: 1, direction: 'credit', amount: 500, createdAt: '2026-12-14T10:00:00Z' },
      { id: 2, direction: 'credit', amount: 500, createdAt: '2026-12-14T10:05:00Z' },
    ], lines)
    expect(m.get(1)?.key).toBe('t1')
    expect(m.has(2)).toBe(false)   // t2 is older than the line: it cannot be its write
  })
})

describe('contactHint', () => {
  it('shows phone and email in full', () => {
    expect(contactHint('anita.sharma@gmail.com', '+919876543412')).toBe('anita.sharma@gmail.com | +91 9876543412')
    expect(contactHint(null, '+1 415 555 0100')).toBe('+1 415 555 0100')
    expect(contactHint(null, '09166993949')).toBe('+91 9166993949')
    expect(contactHint(null, null)).toBe('')
  })
})

describe('customer page history', () => {
  const line = { id: 7, direction: 'debit' as const, kind: 'correction', amount: 1, reason: 'wrong credited', team_note: '1 minus', order_ref: null, expires_on: null, balance_after: 200, actor: 'website@saadaa.in', synced_at: '2026-12-14T11:51:15.658Z', created_at: '2026-12-14T11:51:15Z' }
  it('one line with time, amount, reason, note, balance, code, who', () => {
    expect(historyLine(line)).toBe('14 Dec 2026, 5:21 pm · −₹1 Correction · wrong credited · Note: 1 minus · Balance ₹200 · WL-7 · by website@saadaa.in')
  })
  it('credit shows expiry; newest first; same code replaced; capped', () => {
    const c = historyLine({ ...line, id: 8, direction: 'credit', kind: 'goodwill', amount: 200, team_note: null, expires_on: '2027-03-14', balance_after: 400 })
    expect(c).toContain('+₹200 Goodwill')
    expect(c).toContain('Expires 14 Mar 2027')
    const one = mergeHistory(null, historyLine(line))
    const two = mergeHistory(one, c)
    expect(two.split('\n')).toEqual([c, historyLine(line)])
    expect(mergeHistory(two, historyLine({ ...line, reason: 'edited' })).split('\n')).toHaveLength(2)
    expect(mergeHistory(two, historyLine({ ...line, id: 70 })).split('\n')).toHaveLength(3) // WL-70 is not WL-7
    expect(mergeHistory(Array.from({ length: 45 }, (_, i) => `x · WL-${i + 100}`).join('\n'), c).split('\n')).toHaveLength(40)
  })
})
