/** Client-safe helpers for the Gift cards page (lib/giftcards.ts is server-only: it imports the Sagun flow). */

export type Stage = 'wait' | 'sent' | 'used' | 'off' | 'not'
export const STAGES: { id: Stage | 'all'; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'wait', label: 'Waiting for delivery' }, { id: 'sent', label: 'Sent' },
  { id: 'used', label: 'Redeemed' }, { id: 'off', label: 'Turned off' }, { id: 'not', label: 'Not eligible' },
]

/** Today in IST as YYYY-MM-DD. */
export const todayIST = (now: Date) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)

/** ₹2,297 · ₹3,895.50 — paise only when there are any. */
export function inr(v: number): string {
  const whole = Math.abs(v - Math.round(v)) < 0.005
  return '₹' + v.toLocaleString('en-IN', whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "07 Oct 2026" from a date or an ISO timestamp (timestamps read in IST); `year: false` → "07 Oct". */
export function dayText(v: string, year = true): string {
  const d = v.length > 10 ? todayIST(new Date(v)) : v
  const [y, m, day] = d.split('-')
  return `${day} ${MON[Number(m) - 1]}${year ? ` ${y}` : ''}`
}
export const monthText = (v: string) => { const [y, m] = todayIST(new Date(v)).split('-'); return `${MON[Number(m) - 1]} ${y}` }

