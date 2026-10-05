'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Pencil, Trash2, Ban, CheckCircle2, Mail } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { HistoryButton } from '@/components/history/HistoryButton'
import { PageHero, Panel } from '@/components/kit'
import { AccessMap } from './RolesMatrix'
import { type Member, ROLE_LABEL } from '@/lib/member-view'
import { Avatar, RolePill, StatusPill, ActivityBar, fmtDate, ago } from './member-ui'
import { EditModal, RemoveModal, type EditValues } from './MemberModals'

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

  const btn = 'k-btn !min-h-[36px] text-[12.5px] [@media(pointer:coarse)]:!min-h-[44px]'
  return (
    <>
      <PageHero
        glyph="key"
        kicker={<Link href="/admin" className="inline-flex items-center gap-1 text-[var(--k-brown)] no-underline hover:text-[var(--k-ink)]"><ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Team &amp; access</Link>}
        title={m.name || m.email}
        count={ROLE_LABEL[m.role]}
        text={<>{m.email} · {m.pages}/{m.pagesTotal} pages from role <b>{ROLE_LABEL[m.role]}</b></>}
        actions={<HistoryButton area="users" title="User Panel history" />}
        art={<div className="flex items-center gap-4 rounded-[18px] border border-dashed border-[var(--k-hero-line)] bg-[var(--k-cream-4)] p-4">
          <Avatar m={m} size={64} />
          <span className="flex min-w-0 flex-col gap-1.5"><RolePill role={m.role} /><StatusPill m={m} /><span className="text-[12px] text-[var(--k-mute)]">{m.logins30} sign-in{m.logins30 === 1 ? '' : 's'} · 30 d</span></span>
        </div>}
      />

      {/* ── identity ── */}
      <Panel glyph="people" title="Member overview" sub={m.email}>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={toggleStatus} disabled={busy || me} title={me ? 'You cannot deactivate yourself' : undefined} className={btn}>
            {m.status === 'active' ? <><Ban className="h-4 w-4" /> Deactivate</> : <><CheckCircle2 className="h-4 w-4" /> Reactivate</>}
          </button>
          <button type="button" onClick={() => setEditing(true)} disabled={busy} className={btn}><Pencil className="h-4 w-4" /> Edit</button>
          {mailOk && m.status === 'active' && (
            <button type="button" disabled={busy} onClick={() => call({ url: '/api/admin/invite', method: 'POST', body: JSON.stringify({ email: m.email }) }, `Sign-in link sent to ${m.email}`)} className={btn}>
              <Mail className="h-4 w-4" /> {m.lastLogin ? 'Send sign-in link' : 'Resend invite'}
            </button>
          )}
          <button type="button" onClick={() => setRemoving(true)} disabled={busy || me} className={`${btn} !text-[var(--k-rust)]`}><Trash2 className="h-4 w-4" /> Delete</button>
        </div>
        <dl className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['Last active', <span key="l" title={m.lastLogin}>{m.lastLogin ? fmtDate(m.lastLogin) : 'Never'} <span className="text-[12px] font-normal text-[var(--k-mute)]">{m.lastLogin ? `· ${ago(m.lastLogin)}` : ''}</span></span>],
            ['Joined', fmtDate(m.addedAt)],
            ['Invited by', m.invitedBy || '—'],
            ['Permissions', `${m.pages}/${m.pagesTotal} pages`],
          ].map(([k, val]) => (
            <div key={k as string} className="min-w-0 rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-3 py-2.5">
              <dt className="k-cap">{k}</dt><dd className="m-0 text-[14px] font-extrabold [overflow-wrap:anywhere]">{val}</dd>
            </div>
          ))}
        </dl>
        {m.notes && <p className="mb-0 mt-3 rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-4 py-3 text-[13.5px] text-[var(--k-ink-3)]"><b className="text-[var(--k-ink)]">Notes:</b> {m.notes}</p>}
      </Panel>

      {/* ── activity ── */}
      <Panel glyph="calendar" title="30-day activity" actions={<span className="text-[13px] text-[var(--k-mute)]">{m.logins30} sign-in{m.logins30 === 1 ? '' : 's'}</span>}>
        <div className="flex justify-center overflow-hidden"><ActivityBar count={m.logins30} width={420} /></div>
        <p className="k-ps mb-0 mt-3 block text-[13px]">
          {m.logins30 ? `Signed in ${m.logins30} time${m.logins30 === 1 ? '' : 's'} in the last 30 days.` : 'No sign-ins in the last 30 days.'} Activity is captured from Google sign-ins to this tool.
        </p>
      </Panel>

      {/* ── permissions ── */}
      <Panel glyph="key" title="Access map" sub={<>Effective from role <b className="text-[var(--k-ink)]">{ROLE_LABEL[m.role]}</b></>}>
        <AccessMap role={m.role} />
      </Panel>

      {editing && (
        <EditModal m={m} me={me} busy={busy} onClose={() => setEditing(false)}
          onSubmit={async (v: EditValues) => { if (await call({ method: 'PATCH', body: JSON.stringify({ email: m.email, ...v }) }, 'Member updated')) { setEditing(false); await reload() } }} />
      )}
      {removing && (
        <RemoveModal m={m} busy={busy} onClose={() => setRemoving(false)}
          onConfirm={async () => { if (await call({ method: 'DELETE', body: JSON.stringify({ email: m.email }) }, 'Member removed')) router.push('/admin') }} />
      )}
    </>
  )
}
