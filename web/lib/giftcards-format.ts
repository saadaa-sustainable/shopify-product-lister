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

/** "10:41 PM" (IST) from an ISO timestamp; `seconds` → "10:41:01 PM". */
export function timeText(iso: string, seconds = false): string {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000)
  const h = d.getUTCHours(), pad = (n: number) => String(n).padStart(2, '0')
  return `${h % 12 || 12}:${pad(d.getUTCMinutes())}${seconds ? `:${pad(d.getUTCSeconds())}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}
/** "07 Oct, 10:41 PM" (IST); `year` → "07 Oct 2026, 10:41 PM". */
export const dateTimeText = (iso: string, year = false) => `${dayText(iso, year)}, ${timeText(iso)}`


// ── Gift card programs (gift_card_programs): wording + the create / edit form's checks ─────────

export const PROGRAM_STATUSES = ['draft', 'live', 'paused', 'archived'] as const
export const TRIGGERS = [
  { id: 'order_value', label: 'Order over a value' }, { id: 'product_in_order', label: 'Product in order' }, { id: 'manual_batch', label: 'One-off batch' },
] as const
export const SEND_AFTER = [{ id: 'order_placed', label: 'When ordered' }, { id: 'delivered', label: 'After delivery' }] as const
export const FACES = [{ id: 'yellow', label: 'Yellow' }, { id: 'cream', label: 'Cream' }] as const

export interface ProgramLike { trigger_type: string; min_order_value: number | null; send_after: string; combine_with_offers: boolean }

export function triggerText(p: Pick<ProgramLike, 'trigger_type' | 'min_order_value'>): string {
  if (p.trigger_type === 'manual_batch') return 'One-off batch'
  if (p.min_order_value) return `Order ${inr(Number(p.min_order_value))}+`
  return p.trigger_type === 'product_in_order' ? 'Product in order' : 'Any order'
}
export const sendAfterText = (v: string) => SEND_AFTER.find(s => s.id === v)?.label ?? v
export const offersText = (combine: boolean) => (combine ? 'Works with other offers' : 'Not with GET2 or points')

/** "Diwali Thank You" → "diwali_thank_you" (the slug check is ^[a-z0-9_]+$). */
export const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48)

export interface ProgramFields {
  slug: string; name: string; status: string; card_value: number; validity_days: number | null; trigger_type: string
  min_order_value: number | null; trigger_product_gids: string[]; send_after: string; combine_with_offers: boolean
  notify_customer: boolean; note_prefix: string; design: { face: string; label: string }
}

/** Checks a program form body (the API runs it on every POST / PATCH). Product ids may be bare numbers
 *  or gids, comma / space / line separated; they come back as gids. */
export function programInput(b: Record<string, unknown>): { value: ProgramFields } | { error: string } {
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '')
  const num = (k: string) => (b[k] === '' || b[k] == null ? null : Number(b[k]))
  const name = str('name')
  const slug = str('slug') || slugify(name)
  const value = num('card_value'), days = num('validity_days'), min = num('min_order_value')
  const rawIds = Array.isArray(b.trigger_product_gids) ? b.trigger_product_gids.map(String) : str('trigger_product_gids').split(/[\s,]+/)
  const ids = rawIds.map(s => s.trim()).filter(Boolean)
  const bad = ids.find(s => !/^(gid:\/\/shopify\/Product\/)?\d+$/.test(s))
  const face = (b.design as { face?: unknown } | undefined)?.face
  if (!name || name.length > 80) return { error: 'Name is required (80 characters at most)' }
  if (!/^[a-z0-9_]+$/.test(slug)) return { error: 'Slug: lowercase letters, numbers and _ only' }
  if (!PROGRAM_STATUSES.includes(str('status') as never)) return { error: 'Status must be draft, live, paused or archived' }
  if (value === null || !Number.isFinite(value) || value <= 0 || value > 100000) return { error: 'Card value must be between ₹1 and ₹1,00,000' }
  if (days !== null && (!Number.isInteger(days) || days <= 0 || days > 3650)) return { error: 'Validity: whole days, 1 to 3650 (empty = never expires)' }
  if (!TRIGGERS.some(t => t.id === str('trigger_type'))) return { error: 'Pick when a card is sent' }
  if (min !== null && (!Number.isFinite(min) || min < 0)) return { error: 'Minimum order value must be 0 or more' }
  if (bad) return { error: `Not a product id: ${bad}` }
  if (str('trigger_type') === 'product_in_order' && !ids.length) return { error: 'Add at least one trigger product' }
  if (!SEND_AFTER.some(s => s.id === str('send_after'))) return { error: 'Pick when the card goes out' }
  const notePrefix = str('note_prefix') || name
  if (notePrefix.length > 60) return { error: 'Note prefix: 60 characters at most' }
  return {
    value: {
      slug, name, status: str('status'), card_value: Math.round(value * 100) / 100, validity_days: days, trigger_type: str('trigger_type'),
      min_order_value: min, trigger_product_gids: [...new Set(ids.map(s => (s.startsWith('gid://') ? s : `gid://shopify/Product/${s}`)))],
      send_after: str('send_after'), combine_with_offers: b.combine_with_offers === true, notify_customer: b.notify_customer !== false,
      note_prefix: notePrefix, design: { face: face === 'cream' ? 'cream' : 'yellow', label: name.toUpperCase() },
    },
  }
}
