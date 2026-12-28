/** Pure helpers for what the Wallet screens show. No money rules here (those stay in wallet-rules). */

export interface ViewLine {
  direction: 'credit' | 'debit'; kind: string; amount: number; status: 'pending' | 'synced' | 'failed'
  order_ref: string | null; actor: string | null; source: string; created_at: string; customer_gid: string
}

export const istDate = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3_600_000).toISOString().slice(0, 10)

/** A credit that already went in (or may still) for this order; with no order, one given today without an order.
 *  A later deduct of the same amount on the same order cancels it. Refused lines never count. `lines` newest first.
 *  ponytail: looks at the newest page of the passbook only (50 lines); a server check would cover older ones. */
export function alreadyGiven<T extends ViewLine>(lines: T[], order: string | null, today: string): T | null {
  return lines.find((l, i) => l.direction === 'credit' && l.status !== 'failed' && l.source !== 'shopify'
    && (order ? l.order_ref === order : !l.order_ref && istDate(l.created_at) === today)
    && !lines.slice(0, i).some(x => x.direction === 'debit' && x.status === 'synced' && x.order_ref === l.order_ref && x.amount === l.amount)) ?? null
}

/** Today's own moves (not checkout spends or expiries) from the newest page of lines. `more` = the page was full of
 *  today's lines and there are older ones, so the sums are a floor. */
export function dayFigures(lines: ViewLine[], total: number, today: string, actor?: string) {
  const todays = lines.filter(l => istDate(l.created_at) === today)
  const mine = todays.filter(l => l.source !== 'shopify' && l.status === 'synced' && (!actor || l.actor === actor))
  const sum = (d: 'credit' | 'debit') => Math.round(mine.filter(l => l.direction === d).reduce((t, l) => t + l.amount, 0) * 100) / 100
  return {
    given: sum('credit'), credits: mine.filter(l => l.direction === 'credit').length, taken: sum('debit'),
    customers: [...new Set(todays.filter(l => l.source !== 'shopify' && (!actor || l.actor === actor)).map(l => l.customer_gid))],
    more: todays.length === lines.length && total > lines.length,
  }
}

const rupees = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 })}`

/** Text the team can paste to the customer after Shopify confirmed a credit. Copied only: the Lister sends nothing. */
export function customerMessage(m: { name: string; amount: number; order: string | null; balance: number; expires: string | null }): string {
  return `Hi ${m.name.split(/\s+/)[0]}, ${rupees(m.amount)} store credit is in your SAADAA account${m.order ? ` for order ${m.order}` : ''}. Your balance is ${rupees(m.balance)}. ${m.expires ? `Use it by ${m.expires}.` : 'It never expires.'} Sign in at checkout to use it.`
}
