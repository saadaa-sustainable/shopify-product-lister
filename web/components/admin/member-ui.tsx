'use client'

import { ShieldCheck } from 'lucide-react'
import type { UserRole } from '@/lib/auth'
import { type Member, ROLE_LABEL } from '@/lib/member-view'

/* Small pieces shared by the members table, the cards, the modals and the profile page, so a
 * role pill or a status pill looks the same in every one of them. */

export const DAY = 86_400_000
export const FIELD = 'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--brand-primary)] focus:shadow-[var(--shadow-glow)] focus:outline-none'
export const LABEL = 'mb-1 block text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--text-tertiary)]'
export const CARD = 'rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] shadow-[var(--shadow-xs)]'

export function ago(iso: string): string {
  if (!iso) return 'Never'
  const ms = Date.now() - new Date(iso).getTime()
  if (ms < 60_000) return 'Just now'
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`
  if (ms < DAY) return `${Math.round(ms / 3_600_000)}h ago`
  if (ms < 7 * DAY) return `${Math.round(ms / DAY)}d ago`
  return fmtDate(iso)
}
export const fmtDate = (iso: string) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

export const initials = (name: string, email: string) =>
  (name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('') || email[0] || '?').toUpperCase()
const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)
/** The member's avatar colour — also the top rule on their card and their dot in the hero ring. */
export const avatarColor = (email: string) => `hsl(${hue(email)} 55% 45%)`

export const isOnline = (m: Pick<Member, 'lastLogin'>) => !!m.lastLogin && Date.now() - new Date(m.lastLogin).getTime() < DAY

export function Avatar({ m, size = 44, className = '' }: { m: Pick<Member, 'name' | 'email' | 'picture' | 'lastLogin'>; size?: number; className?: string }) {
  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }}>
      {m.picture
        ? <img src={m.picture} alt="" referrerPolicy="no-referrer" className="h-full w-full rounded-full object-cover" />
        : <span className="flex h-full w-full items-center justify-center rounded-full font-semibold text-white" style={{ background: avatarColor(m.email), fontSize: size * 0.34 }}>{initials(m.name, m.email)}</span>}
      {isOnline(m) && <span className="absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-[var(--k-paper)] bg-[var(--k-green)]" style={{ width: size * 0.28, height: size * 0.28 }} title="Signed in today" />}
    </span>
  )
}

const ROLE_CLS: Record<UserRole, string> = {
  admin: 'bg-[var(--k-ink-fixed,#161513)] text-[#F5CE3E] border-transparent',
  uploader: 'bg-[var(--k-chip-bg)] text-[var(--k-brown)] border-[var(--k-line-2)]',
  graphic: 'bg-[var(--k-chip-bg)] text-[var(--k-ink-3)] border-[var(--k-line)]',
  wallet: 'bg-[var(--k-chip-bg)] text-[var(--k-green)] border-[var(--k-line)]',
  wallet_lead: 'bg-[var(--k-chip-bg)] text-[var(--k-green)] border-[var(--k-line-2)]',
  performance: 'bg-[var(--k-chip-bg)] text-[var(--k-brown)] border-[var(--k-line-2)]',
}

export function RolePill({ role, size = 'md' }: { role: UserRole; size?: 'sm' | 'md' }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-semibold ${ROLE_CLS[role]} ${size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-[11px]'}`}>
      {role === 'admin' && <ShieldCheck className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden />} {ROLE_LABEL[role]}
    </span>
  )
}

export function StatusPill({ m, size = 'md' }: { m: Pick<Member, 'status' | 'lastLogin'>; size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'text-[11px]' : 'text-[12px]'
  if (m.status === 'deactivated') return <span className={`k-st ${cls}`} style={{ color: 'var(--k-mute)' }}>Deactivated</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`k-st ${cls}`} style={{ color: 'var(--k-green)' }}>Active</span>
      {!m.lastLogin && <span className={`k-st ${cls}`} style={{ color: 'var(--k-rust)' }}>Awaiting login</span>}
    </span>
  )
}

/** Thirty tiny bars — one per day — that fill up with the member's sign-ins. */
export function ActivityBar({ count, width = 96 }: { count: number; width?: number }) {
  const lit = Math.min(30, count)
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex items-end gap-px" style={{ width }} aria-hidden="true">
        {Array.from({ length: 30 }, (_, i) => (
          <span key={i} className={`flex-1 rounded-sm ${i < lit ? 'bg-[var(--k-green)]' : 'bg-[var(--k-line)]'}`} style={{ height: i < lit ? 8 : 3 }} />
        ))}
      </span>
      <span className="text-[12px] font-semibold tabular-nums text-[var(--k-ink-3)]">{count}</span>
    </span>
  )
}
