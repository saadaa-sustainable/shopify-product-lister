'use client'

import { useEffect, useMemo, useState } from 'react'
import { Users, UserCheck, ShieldCheck, Clock, Zap, Search, RefreshCw, Download, LayoutList, LayoutGrid, UserPlus, MoreHorizontal, Mail, Trash2, Pencil, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import { Tabs } from '@/components/ui/Tabs'
import { EmptyState } from '@/components/ui/EmptyState'
import Skeleton from '@/components/ui/Skeleton'
import { useToast } from '@/components/ui/Toast'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/DropdownMenu'
import { useUrlParam } from '@/lib/use-url-param'
import type { UserRole } from '@/lib/auth'
import { RolesMatrix } from './RolesMatrix'

interface Member {
  email: string; name: string; role: UserRole; position: number
  addedAt: string; invitedBy: string; lastLogin: string; picture: string
}

const ROLE_LABEL: Record<UserRole, string> = { admin: 'Admin', uploader: 'Uploader', graphic: 'Graphic' }
const ROLE_CLS: Record<UserRole, string> = {
  admin: 'bg-[var(--warning-bg)] text-[var(--warning-text)]',
  uploader: 'bg-[var(--info-bg)] text-[var(--info-text)]',
  graphic: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]',
}
const FIELD = 'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--brand-primary)] focus:shadow-[var(--shadow-glow)] focus:outline-none'
const TOOLBTN = 'min-h-[36px] gap-1.5 px-2.5 text-[12.5px] sm:min-h-[40px] sm:gap-2 sm:px-3 sm:text-[13px]'
const CARD = 'rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] shadow-[var(--shadow-xs)]'

const DAY = 86_400_000
function ago(iso: string): string {
  if (!iso) return 'Never'
  const ms = Date.now() - new Date(iso).getTime()
  if (ms < 60_000) return 'Just now'
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} min ago`
  if (ms < DAY) return `${Math.round(ms / 3_600_000)} hr ago`
  if (ms < 30 * DAY) return `${Math.round(ms / DAY)}d ago`
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
const initials = (name: string, email: string) =>
  (name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('') || email[0] || '?').toUpperCase()
const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)

function Avatar({ m, size = 40 }: { m: Member; size?: number }) {
  const online = m.lastLogin && Date.now() - new Date(m.lastLogin).getTime() < DAY
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      {m.picture
        ? <img src={m.picture} alt="" referrerPolicy="no-referrer" className="h-full w-full rounded-full object-cover" />
        : <span className="flex h-full w-full items-center justify-center rounded-full text-[13px] font-bold text-white"
            style={{ background: `hsl(${hue(m.email)} 55% 45%)` }}>{initials(m.name, m.email)}</span>}
      {online && <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--bg-white)] bg-[var(--success-mid)]" title="Signed in today" />}
    </span>
  )
}

type Status = 'active' | 'pending'
const statusOf = (m: Member): Status => m.lastLogin ? 'active' : 'pending'

/** Team & access. The sheet is the source of truth; Google proves identity; this panel decides
 *  who is on the list and as what. Modelled on the Creator Hub user panel. */
export function TeamPanel({ currentEmail }: { currentEmail: string }) {
  const { show } = useToast()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [mailOk, setMailOk] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useUrlParam('tab', 'members')
  const [q, setQ] = useState('')
  const [role, setRole] = useState<'' | UserRole>('')
  const [status, setStatus] = useState<'' | Status>('')
  const [active, setActive] = useState<'' | '1' | '7' | '30'>('')
  const [layout, setLayout] = useState<'table' | 'cards'>('table')
  const [busy, setBusy] = useState<string | null>(null)
  const [invite, setInvite] = useState(false)
  const [editing, setEditing] = useState<Member | null>(null)
  const [removing, setRemoving] = useState<Member | null>(null)

  const load = async () => {
    setError(null)
    try {
      const r = await fetch('/api/admin/users')
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Could not load the team')
      setMembers(j.users); setMailOk(j.mailConfigured !== false)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the team') }
  }
  useEffect(() => { void load() }, [])

  const stats = useMemo(() => {
    const all = members ?? []
    const now = Date.now()
    return {
      members: all.length,
      active: all.filter(m => m.lastLogin).length,
      admins: all.filter(m => m.role === 'admin').length,
      pending: all.filter(m => !m.lastLogin).length,
      today: all.filter(m => m.lastLogin && now - new Date(m.lastLogin).getTime() < DAY).length,
      byRole: { admin: 0, uploader: 0, graphic: 0, ...Object.fromEntries(all.map(m => [m.role, all.filter(x => x.role === m.role).length])) } as Record<UserRole, number>,
    }
  }, [members])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const cutoff = active ? Date.now() - Number(active) * DAY : 0
    return (members ?? [])
      .filter(m => !needle || m.name.toLowerCase().includes(needle) || m.email.includes(needle))
      .filter(m => !role || m.role === role)
      .filter(m => !status || statusOf(m) === status)
      .filter(m => !cutoff || (m.lastLogin && new Date(m.lastLogin).getTime() >= cutoff))
      .sort((a, b) => (b.lastLogin || '').localeCompare(a.lastLogin || '') || a.name.localeCompare(b.name))
  }, [members, q, role, status, active])

  /** One call shape for every mutation: busy flag, error toast, reload. `ok` may be omitted when
   *  the caller wants to phrase the success itself (the invite depends on whether mail went). */
  const call = async (label: string, init: RequestInit & { url?: string }, ok?: string) => {
    setBusy(label)
    try {
      const r = await fetch(init.url ?? '/api/admin/users', { headers: { 'Content-Type': 'application/json' }, ...init })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Failed')
      if (ok) show(ok, { tone: 'success' })
      await load(); return j as Record<string, unknown>
    } catch (e) { show(e instanceof Error ? e.message : 'Failed', { tone: 'error' }); return null }
    finally { setBusy(null) }
  }

  const exportCsv = () => {
    const lines = [['Name', 'Email', 'Role', 'Status', 'Last active', 'Invited by', 'Added'].join(','),
      ...rows.map(m => [m.name, m.email, m.role, statusOf(m), m.lastLogin, m.invitedBy, m.addedAt].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    a.download = `team-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  const tiles = [
    { icon: Users, label: 'Members', value: stats.members, cls: 'bg-[var(--info-bg)] text-[var(--info-text)]' },
    { icon: UserCheck, label: 'Active', value: stats.active, cls: 'bg-[var(--success-bg)] text-[var(--success-text)]' },
    { icon: ShieldCheck, label: 'Admins', value: stats.admins, cls: 'bg-[var(--warning-bg)] text-[var(--warning-text)]' },
    { icon: Clock, label: 'Pending', value: stats.pending, cls: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]', hint: 'invited, never signed in' },
    { icon: Zap, label: 'Online today', value: stats.today, cls: 'bg-[var(--error-bg)] text-[var(--error-text)]' },
  ]

  return (
    <div className="space-y-4">
      {/* ── hero: the numbers ── */}
      <section className={`${CARD} p-4 sm:p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--brand-tint)] text-[var(--text-link)]"><Users className="h-5 w-5" /></span>
            <div>
              <h2 className="font-display text-[20px] font-semibold text-[var(--text-primary)]">Team &amp; access</h2>
              <p className="text-[12.5px] text-[var(--text-secondary)]">{stats.members} members · 3 roles · <span className="font-medium text-[var(--text-primary)]">Saadaa workspace</span></p>
            </div>
          </div>
          <Button size="sm" className={TOOLBTN} onClick={() => setInvite(true)}><UserPlus className="h-4 w-4" /> Invite member</Button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
          {tiles.map(t => { const Icon = t.icon; return (
            <div key={t.label} className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)]/60 p-3">
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${t.cls}`}><Icon className="h-4 w-4" /></span>
              <div className="mt-2 font-display text-[24px] font-semibold leading-none tabular-nums text-[var(--text-primary)]">{members ? t.value : '—'}</div>
              <div className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">{t.label}</div>
            </div>) })}
        </div>
      </section>

      {!mailOk && members && (
        <div className="flex gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3 text-[12.5px] text-[var(--warning-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Invite emails are off — <code>GOOGLE_APPS_SCRIPT_EMAIL_URL</code> isn&rsquo;t set. Members are still added; tell them to sign in with Google.
        </div>
      )}

      <Tabs compact active={tab} onChange={setTab} tabs={[
        { id: 'members', label: <>Members <span className="ml-1 opacity-60">{stats.members}</span></> },
        { id: 'roles', label: <>Roles &amp; permissions <span className="ml-1 opacity-60">3</span></> },
      ]} />

      {tab === 'roles' && <RolesMatrix counts={stats.byRole} />}

      {tab === 'members' && (
        <>
          {/* ── filters ── */}
          <section className={`${CARD} grid gap-3 p-3 sm:grid-cols-4 sm:p-4`}>
            {[
              { label: 'Search', node: <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" /><input aria-label="Search members" value={q} onChange={e => setQ(e.target.value)} placeholder="Name or email…" className={FIELD + ' pl-9'} /></div> },
              { label: 'Role', node: <select aria-label="Filter by role" value={role} onChange={e => setRole(e.target.value as '' | UserRole)} className={FIELD}><option value="">All roles</option>{(Object.keys(ROLE_LABEL) as UserRole[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select> },
              { label: 'Status', node: <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value as '' | Status)} className={FIELD}><option value="">All status</option><option value="active">Active</option><option value="pending">Pending</option></select> },
              { label: 'Last active', node: <select aria-label="Filter by last active" value={active} onChange={e => setActive(e.target.value as typeof active)} className={FIELD}><option value="">All activity</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select> },
            ].map(f => <label key={f.label} className="block"><span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">{f.label}</span>{f.node}</label>)}
          </section>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-[var(--border-primary)] bg-[var(--bg-page-alt)] p-0.5">
              {(['table', 'cards'] as const).map(l => (
                <button key={l} type="button" onClick={() => setLayout(l)} aria-pressed={layout === l}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12.5px] font-semibold capitalize transition-colors ${layout === l ? 'bg-[var(--text-primary)] text-[var(--bg-white)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
                  {l === 'table' ? <LayoutList className="h-3.5 w-3.5" /> : <LayoutGrid className="h-3.5 w-3.5" />} {l}
                </button>
              ))}
            </div>
            <Button size="sm" variant="secondary" className={TOOLBTN} onClick={load} disabled={!members}><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
            <Button size="sm" variant="secondary" className={TOOLBTN} onClick={exportCsv} disabled={!rows.length}><Download className="h-3.5 w-3.5" /> CSV</Button>
            <span className="ml-auto text-[12.5px] text-[var(--text-secondary)]">Showing <b className="text-[var(--text-primary)]">{rows.length}</b> of {stats.members}</span>
          </div>

          {error && <EmptyState icon={<AlertTriangle className="h-6 w-6 text-[var(--error-text)]" />} title="Could not load the team" hint={error} action={<Button variant="secondary" onClick={load}>Try again</Button>} />}
          {!members && !error && <div className={`${CARD} divide-y divide-[var(--border-soft)]`}>{[0, 1, 2, 3].map(i => <div key={i} className="flex items-center gap-3 px-4 py-3.5"><Skeleton width="40px" height="40px" borderRadius="999px" /><div className="flex-1 space-y-2"><Skeleton width="30%" height="13px" /><Skeleton width="45%" height="10px" /></div></div>)}</div>}

          {members && layout === 'table' && (
            <div className={`${CARD} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-[var(--bg-page-alt)]">
                    <tr>{['Member', 'Role', 'Status', 'Last active', 'Invited by', 'Added', ''].map(h => <th key={h} className="whitespace-nowrap px-4 py-2.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map(m => (
                      <tr key={m.email} className="border-t border-[var(--border-soft)] transition-colors hover:bg-[var(--bg-page-alt)]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar m={m} />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[var(--text-primary)]">{m.name || <span className="text-[var(--text-tertiary)]">Unnamed</span>}{m.email === currentEmail && <span className="ml-1.5 text-[11px] font-medium text-[var(--text-tertiary)]">(you)</span>}</div>
                              <div className="truncate text-[12px] text-[var(--text-tertiary)]">{m.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3"><span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${ROLE_CLS[m.role]}`}><ShieldCheck className="h-3 w-3" /> {ROLE_LABEL[m.role]}</span></td>
                        <td className="px-4 py-3">{statusOf(m) === 'active'
                          ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--success-bg)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--success-text)]"><span className="h-1.5 w-1.5 rounded-full bg-[var(--success-mid)]" /> Active</span>
                          : <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--text-secondary)]"><span className="h-1.5 w-1.5 rounded-full bg-[var(--border-strong)]" /> Pending</span>}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-[var(--text-secondary)]" title={m.lastLogin || 'Has not signed in yet'}>{ago(m.lastLogin)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-[12.5px] text-[var(--text-tertiary)]">{m.invitedBy || '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-[12.5px] text-[var(--text-tertiary)]">{m.addedAt ? new Date(m.addedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                        <td className="px-2 py-3 text-right">
                          <RowMenu m={m} me={m.email === currentEmail} busy={busy === m.email} mailOk={mailOk}
                            onEdit={() => setEditing(m)} onRemove={() => setRemoving(m)}
                            onResend={() => call(m.email, { url: '/api/admin/invite', method: 'POST', body: JSON.stringify({ email: m.email }) }, `Invite resent to ${m.email}`)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.length && <EmptyState icon={<Users className="h-6 w-6 text-[var(--text-link)]" />} title="No members match" hint="Try a different search or filter." />}
            </div>
          )}

          {members && layout === 'cards' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map(m => (
                <div key={m.email} className={`${CARD} flex items-start gap-3 p-4`}>
                  <Avatar m={m} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><div className="truncate font-semibold text-[var(--text-primary)]">{m.name || 'Unnamed'}</div><div className="truncate text-[12px] text-[var(--text-tertiary)]">{m.email}</div></div>
                      <RowMenu m={m} me={m.email === currentEmail} busy={busy === m.email} mailOk={mailOk}
                        onEdit={() => setEditing(m)} onRemove={() => setRemoving(m)}
                        onResend={() => call(m.email, { url: '/api/admin/invite', method: 'POST', body: JSON.stringify({ email: m.email }) }, `Invite resent to ${m.email}`)} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${ROLE_CLS[m.role]}`}>{ROLE_LABEL[m.role]}</span>
                      <span className="text-[var(--text-tertiary)]">{statusOf(m) === 'active' ? `Active · ${ago(m.lastLogin)}` : 'Pending invite'}</span>
                    </div>
                  </div>
                </div>
              ))}
              {!rows.length && <div className="sm:col-span-2 lg:col-span-3"><EmptyState icon={<Users className="h-6 w-6 text-[var(--text-link)]" />} title="No members match" hint="Try a different search or filter." /></div>}
            </div>
          )}
        </>
      )}

      {invite && (
        <InviteModal busy={busy === 'invite'} mailOk={mailOk} onClose={() => setInvite(false)}
          onSubmit={async v => {
            const j = await call('invite', { method: 'POST', body: JSON.stringify(v) })
            if (!j) return
            setInvite(false)
            if (j.mailed) show(`Invite emailed to ${v.email}`, { tone: 'success' })
            else show(`${v.name} added — the invite email was not sent`, { tone: 'error' })
          }} />
      )}
      {editing && (
        <EditModal m={editing} me={editing.email === currentEmail} busy={busy === editing.email} onClose={() => setEditing(null)}
          onSubmit={async v => { const j = await call(editing.email, { method: 'PATCH', body: JSON.stringify({ email: editing.email, ...v }) }, 'Member updated'); if (j) setEditing(null) }} />
      )}
      {removing && (
        <Modal open onClose={() => setRemoving(null)} title={`Remove ${removing.name || removing.email}?`}>
          <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">They lose access the moment their next request hits the server. Their Google account is untouched — they just aren&rsquo;t on the list any more.</p>
          <div className="mt-5 flex gap-2">
            <Button variant="danger" disabled={busy === removing.email} onClick={async () => { const j = await call(removing.email, { method: 'DELETE', body: JSON.stringify({ email: removing.email }) }, 'Member removed'); if (j) setRemoving(null) }}>
              {busy === removing.email ? <Spinner /> : <Trash2 className="h-4 w-4" />} Remove
            </Button>
            <Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function RowMenu({ m, me, busy, mailOk, onEdit, onRemove, onResend }: { m: Member; me: boolean; busy: boolean; mailOk: boolean; onEdit: () => void; onRemove: () => void; onResend: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Actions for ${m.name || m.email}`} disabled={busy}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-40">
          {busy ? <Spinner /> : <MoreHorizontal className="h-4 w-4" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}><Pencil className="h-4 w-4" /> Edit name or role</DropdownMenuItem>
        <DropdownMenuItem onSelect={onResend} disabled={!mailOk}><Mail className="h-4 w-4" /> {m.lastLogin ? 'Send sign-in link' : 'Resend invite'}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onRemove} disabled={me} className="text-[var(--error-text)] data-[highlighted]:bg-[var(--error-bg)] data-[highlighted]:text-[var(--error-text)]">
          <Trash2 className="h-4 w-4" /> {me ? 'Cannot remove yourself' : 'Remove from team'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function InviteModal({ busy, mailOk, onClose, onSubmit }: { busy: boolean; mailOk: boolean; onClose: () => void; onSubmit: (v: { email: string; name: string; role: UserRole }) => void }) {
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [role, setRole] = useState<UserRole>('uploader')
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && name.trim()
  return (
    <Modal open onClose={onClose} title="Invite a team member">
      <p className="text-[13px] text-[var(--text-secondary)]">They sign in with the Google account you invite. No password to share.</p>
      <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); if (valid) onSubmit({ email: email.trim().toLowerCase(), name: name.trim(), role }) }}>
        <label className="block text-sm"><span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Work email</span><input autoFocus type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@saadaa.in" className={FIELD} /></label>
        <label className="block text-sm"><span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Name</span><input value={name} onChange={e => setName(e.target.value)} placeholder="As it should appear" className={FIELD} /></label>
        <div className="text-sm"><span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Role</span>
          <div className="grid grid-cols-3 gap-1.5">{(Object.keys(ROLE_LABEL) as UserRole[]).map(r => (
            <button key={r} type="button" onClick={() => setRole(r)} aria-pressed={role === r}
              className={`rounded-lg border px-2 py-2 text-[13px] font-semibold transition-colors ${role === r ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--text-primary)]' : 'border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-mid)]'}`}>{ROLE_LABEL[r]}</button>))}</div>
        </div>
        {!mailOk && <p className="rounded-lg bg-[var(--warning-bg)] px-3 py-2 text-[12px] text-[var(--warning-text)]">Email isn&rsquo;t configured, so no invite will be sent — they can still sign in with Google.</p>}
        <div className="flex gap-2 pt-1">
          <Button type="submit" disabled={!valid || busy}>{busy ? <Spinner /> : <UserPlus className="h-4 w-4" />} {mailOk ? 'Add and send invite' : 'Add member'}</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  )
}

function EditModal({ m, me, busy, onClose, onSubmit }: { m: Member; me: boolean; busy: boolean; onClose: () => void; onSubmit: (v: { name: string; role: UserRole }) => void }) {
  const [name, setName] = useState(m.name); const [role, setRole] = useState<UserRole>(m.role)
  return (
    <Modal open onClose={onClose} title={`Edit ${m.name || m.email}`}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (name.trim()) onSubmit({ name: name.trim(), role }) }}>
        <label className="block text-sm"><span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Name</span><input autoFocus value={name} onChange={e => setName(e.target.value)} className={FIELD} /></label>
        <div className="text-sm"><span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Role</span>
          <div className="grid grid-cols-3 gap-1.5">{(Object.keys(ROLE_LABEL) as UserRole[]).map(r => (
            <button key={r} type="button" onClick={() => setRole(r)} aria-pressed={role === r} disabled={me && r !== 'admin'}
              className={`rounded-lg border px-2 py-2 text-[13px] font-semibold transition-colors disabled:opacity-40 ${role === r ? 'border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--text-primary)]' : 'border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-mid)]'}`}>{ROLE_LABEL[r]}</button>))}</div>
          {me && <p className="mt-1.5 text-[11.5px] text-[var(--text-tertiary)]">You can&rsquo;t take away your own admin access.</p>}
        </div>
        <p className="text-[11.5px] text-[var(--text-tertiary)]">Email can&rsquo;t change — it is the Google account they sign in with. Remove and re-invite instead.</p>
        <div className="flex gap-2 pt-1">
          <Button type="submit" disabled={!name.trim() || busy}>{busy ? <Spinner /> : null} Save</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  )
}
