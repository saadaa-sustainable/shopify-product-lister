'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Users, Pencil, Trash2, Ban, CheckCircle2, Sparkles, ShieldCheck, Check, Minus, Mail } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { NAV_ITEMS, NAV_GROUPS } from '@/lib/nav-items'
import { type Member, ROLE_LABEL } from '@/lib/member-view'
import { Avatar, RolePill, StatusPill, ActivityBar, fmtDate, ago, CARD, LABEL } from './member-ui'
import { EditModal, RemoveModal, type EditValues } from './MemberModals'

const BTN = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 text-[13.5px] font-semibold transition-colors disabled:opacity-40'

/** One member, in full — the page the row's Profile button opens. Mirrors the Creator Hub
 *  profile: identity card, 30-day activity, and the permissions the role actually grants. */
export function MemberProfile({ initial, currentEmail, mailOk }: { initial: Member; currentEmail: string; mailOk: boolean }) {
  const router = useRouter()
  const { show } = useToast()
  const [m, setM] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const me = m.email === currentEmail

  const reload = async () => {
    const r = await fetch('/api/admin/users'); const j = await r.json()
    const next = (j.users as Member[] | undefined)?.find(u => u.email === m.email)
    if (next) setM(next)
  }
  const call = async (init: RequestInit & { url?: string }, ok: string) => {
    setBusy(true)
    try {
      const r = await fetch(init.url ?? '/api/admin/users', { headers: { 'Content-Type': 'application/json' }, ...init })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Failed')
      show(ok, { tone: 'success' }); return true
    } catch (e) { show(e instanceof Error ? e.message : 'Failed', { tone: 'error' }); return false }
    finally { setBusy(false) }
  }

  const toggleStatus = async () => {
    const status = m.status === 'active' ? 'deactivated' : 'active'
    if (await call({ method: 'PATCH', body: JSON.stringify({ email: m.email, status, reason: `${status === 'deactivated' ? 'Deactivated' : 'Reactivated'} from the profile page` }) }, status === 'deactivated' ? 'Member deactivated' : 'Member reactivated')) await reload()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand-tint)] text-[var(--text-link)]"><Users className="h-7 w-7" /></span>
        <h2 className="font-display text-[30px] font-bold leading-tight text-[var(--text-primary)] sm:text-[36px]">{m.name || m.email}</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--text-secondary)]"><Sparkles className="h-3.5 w-3.5" /> {ROLE_LABEL[m.role]}</span>
      </div>
      <Link href="/admin" className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"><ArrowLeft className="h-4 w-4" /> Back to all users</Link>

      {/* ── identity ── */}
      <section className={`${CARD} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-start gap-5">
          <Avatar m={m} size={80} />
          <div className="min-w-0 flex-1">
            <div className="text-[22px] font-bold text-[var(--text-primary)]">{m.name || 'Unnamed'}</div>
            <div className="text-[14px] text-[var(--text-tertiary)]">{m.email}</div>
            <div className="mt-2 flex flex-wrap items-center gap-2"><RolePill role={m.role} /><StatusPill m={m} /></div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={toggleStatus} disabled={busy || me} title={me ? 'You cannot deactivate yourself' : undefined}
                className={`${BTN} border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-primary)] hover:bg-[var(--bg-page-alt)]`}>
                {m.status === 'active' ? <><Ban className="h-4 w-4" /> Deactivate</> : <><CheckCircle2 className="h-4 w-4" /> Reactivate</>}
              </button>
              <button type="button" onClick={() => setEditing(true)} disabled={busy} className={`${BTN} border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-primary)] hover:bg-[var(--bg-page-alt)]`}><Pencil className="h-4 w-4" /> Edit</button>
              {mailOk && m.status === 'active' && (
                <button type="button" disabled={busy} onClick={() => call({ url: '/api/admin/invite', method: 'POST', body: JSON.stringify({ email: m.email }) }, `Sign-in link sent to ${m.email}`)}
                  className={`${BTN} border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-primary)] hover:bg-[var(--bg-page-alt)]`}><Mail className="h-4 w-4" /> {m.lastLogin ? 'Send sign-in link' : 'Resend invite'}</button>
              )}
              <button type="button" onClick={() => setRemoving(true)} disabled={busy || me} className={`${BTN} border-[var(--error-bg)] bg-[var(--error-bg)]/60 text-[var(--error-text)] hover:bg-[var(--error-bg)]`}><Trash2 className="h-4 w-4" /> Delete</button>
            </div>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[var(--border-soft)] pt-5 sm:grid-cols-4">
          <div><dt className={LABEL}>Last active</dt><dd className="text-[14px] font-semibold text-[var(--text-primary)]" title={m.lastLogin}>{m.lastLogin ? fmtDate(m.lastLogin) : 'Never'} <span className="text-[12px] font-normal text-[var(--text-tertiary)]">{m.lastLogin ? `· ${ago(m.lastLogin)}` : ''}</span></dd></div>
          <div><dt className={LABEL}>Joined</dt><dd className="text-[14px] font-semibold text-[var(--text-primary)]">{fmtDate(m.addedAt)}</dd></div>
          <div><dt className={LABEL}>Invited by</dt><dd className="truncate text-[14px] font-semibold text-[var(--text-primary)]">{m.invitedBy || '—'}</dd></div>
          <div><dt className={LABEL}>Permissions</dt><dd className="text-[14px] font-semibold text-[var(--text-primary)]">{m.pages}/{m.pagesTotal} pages</dd></div>
        </dl>
        {m.notes && <p className="mt-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-4 py-3 text-[13.5px] text-[var(--text-secondary)]"><b className="text-[var(--text-primary)]">Notes:</b> {m.notes}</p>}
      </section>

      {/* ── activity ── */}
      <section className={`${CARD} p-5 sm:p-6`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-display text-[19px] font-bold text-[var(--text-primary)]"><Sparkles className="h-5 w-5" /> 30-day activity</h3>
          <span className="text-[13px] text-[var(--text-tertiary)]">{m.logins30} sign-in{m.logins30 === 1 ? '' : 's'}</span>
        </div>
        <div className="mt-5 flex justify-center"><ActivityBar count={m.logins30} width={520} /></div>
        <p className="mt-4 text-[13px] text-[var(--text-secondary)]">
          {m.logins30 ? `Signed in ${m.logins30} time${m.logins30 === 1 ? '' : 's'} in the last 30 days.` : 'No sign-ins in the last 30 days.'} Activity is captured from Google sign-ins to this tool.
        </p>
      </section>

      {/* ── permissions ── */}
      <section className={`${CARD} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-display text-[19px] font-bold text-[var(--text-primary)]"><ShieldCheck className="h-5 w-5" /> Permissions</h3>
          <span className="text-[13px] text-[var(--text-tertiary)]">Effective from role <b className="text-[var(--text-primary)]">{ROLE_LABEL[m.role]}</b></span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {NAV_GROUPS.flatMap(g => NAV_ITEMS.filter(i => i.group === g)).map(i => {
            const ok = i.roles.includes(m.role); const Icon = i.icon
            return (
              <div key={i.id} className={`flex items-start gap-3 rounded-xl border p-3.5 ${ok ? 'border-[var(--success-mid)]/30 bg-[var(--success-bg)]/40' : 'border-[var(--border-soft)] bg-[var(--bg-page-alt)]/50 opacity-70'}`}>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-[var(--success-bg)] text-[var(--success-text)]' : 'bg-[var(--bg-muted)] text-[var(--text-tertiary)]'}`}>{ok ? <Check className="h-4 w-4" /> : <Minus className="h-4 w-4" />}</span>
                <span className="min-w-0"><span className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text-primary)]"><Icon className="h-3.5 w-3.5 text-[var(--text-tertiary)]" /> {i.label}</span><span className="block text-[12px] text-[var(--text-tertiary)]">{i.href} · {i.group}</span></span>
              </div>
            )
          })}
        </div>
      </section>

      {editing && (
        <EditModal m={m} me={me} busy={busy} onClose={() => setEditing(false)}
          onSubmit={async (v: EditValues) => { if (await call({ method: 'PATCH', body: JSON.stringify({ email: m.email, ...v }) }, 'Member updated')) { setEditing(false); await reload() } }} />
      )}
      {removing && (
        <RemoveModal m={m} busy={busy} onClose={() => setRemoving(false)}
          onConfirm={async () => { if (await call({ method: 'DELETE', body: JSON.stringify({ email: m.email }) }, 'Member removed')) router.push('/admin') }} />
      )}
    </div>
  )
}
