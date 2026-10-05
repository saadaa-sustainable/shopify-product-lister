'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { Users, Search, RefreshCw, Download, LayoutList, LayoutGrid, UserPlus, MoreHorizontal, Mail, Trash2, Pencil, AlertTriangle, ClipboardCopy, User, Ban, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import Skeleton from '@/components/ui/Skeleton'
import { useToast } from '@/components/ui/Toast'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/DropdownMenu'
import { HistoryButton } from '@/components/history/HistoryButton'
import { PageHero, StatStrip, StickyTabs } from '@/components/kit'
import { useUrlParam } from '@/lib/use-url-param'
import type { UserRole } from '@/lib/auth'
import { type Member, ROLE_LABEL } from '@/lib/member-view'
import { RolesMatrix } from './RolesMatrix'
import { Avatar, RolePill, StatusPill, ActivityBar, ago, fmtDate, initials, avatarColor, DAY } from './member-ui'
import { InviteModal, EditModal, RemoveModal, type InviteValues, type EditValues } from './MemberModals'

const SELECT = 'k-field !w-auto min-w-0 flex-[1_1_140px] cursor-pointer !text-[13.5px] font-bold sm:flex-none'

/** Team & access — modelled on the Creator Hub user panel so every Saadaa tool reads the same.
 *  The sheet is the source of truth; Google proves identity; this decides who is on the list. */
export function TeamPanel({ currentEmail }: { currentEmail: string }) {
  const { show } = useToast()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [mailOk, setMailOk] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useUrlParam('tab', 'members')
  const [q, setQ] = useState('')
  const [role, setRole] = useState<'' | UserRole>('')
  const [status, setStatus] = useState<'' | 'active' | 'pending' | 'deactivated'>('')
  const [active, setActive] = useState<'' | '1' | '7' | '30'>('')
  const [layout, setLayout] = useUrlParam('view', 'cards')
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
    const byRole = { admin: 0, uploader: 0, graphic: 0 } as Record<UserRole, number>
    all.forEach(m => { byRole[m.role]++ })
    return {
      members: all.length,
      active: all.filter(m => m.status === 'active' && m.lastLogin).length,
      admins: all.filter(m => m.role === 'admin' && m.status === 'active').length,
      pending: all.filter(m => m.status === 'active' && !m.lastLogin).length,
      today: all.filter(m => m.lastLogin && now - new Date(m.lastLogin).getTime() < DAY).length,
      byRole,
    }
  }, [members])

  const statusOf = (m: Member) => m.status === 'deactivated' ? 'deactivated' : m.lastLogin ? 'active' : 'pending'
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const cutoff = active ? Date.now() - Number(active) * DAY : 0
    return (members ?? [])
      .filter(m => !needle || m.name.toLowerCase().includes(needle) || m.email.includes(needle) || m.notes.toLowerCase().includes(needle))
      .filter(m => !role || m.role === role)
      .filter(m => !status || statusOf(m) === status)
      .filter(m => !cutoff || (m.lastLogin && new Date(m.lastLogin).getTime() >= cutoff))
      .sort((a, b) => (b.lastLogin || '').localeCompare(a.lastLogin || '') || a.name.localeCompare(b.name))
  }, [members, q, role, status, active])

  /** One shape for every mutation: busy flag, error toast, reload. */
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
  const resend = (m: Member) => call(m.email, { url: '/api/admin/invite', method: 'POST', body: JSON.stringify({ email: m.email }) }, `Invite sent to ${m.email}`)
  const setMemberStatus = (m: Member, s: 'active' | 'deactivated') =>
    call(m.email, { method: 'PATCH', body: JSON.stringify({ email: m.email, status: s, reason: s === 'deactivated' ? 'Deactivated from the user panel' : 'Reactivated from the user panel' }) }, s === 'deactivated' ? `${m.name} deactivated` : `${m.name} reactivated`)
  const copyEmail = (m: Member) => { navigator.clipboard.writeText(m.email).then(() => show('Email copied'), () => show('Could not copy', { tone: 'error' })) }

  const exportCsv = () => {
    const head = ['Name', 'Email', 'Role', 'Status', 'Last active', '30-day sign-ins', 'Invited by', 'Joined', 'Notes']
    const lines = [head.join(','), ...rows.map(m => [m.name, m.email, m.role, statusOf(m), m.lastLogin, m.logins30, m.invitedBy, m.addedAt, m.notes].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    a.download = `team-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  const v = (n: number) => members ? n : '—'

  const rowMenu = (m: Member) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`More actions for ${m.name || m.email}`} disabled={busy === m.email} className="k-icon-btn disabled:opacity-40">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild><Link href={`/admin/users/${encodeURIComponent(m.email)}`}><User className="h-4 w-4" /> Open profile</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={() => resend(m)} disabled={!mailOk || m.status === 'deactivated'}><Mail className="h-4 w-4" /> {m.lastLogin ? 'Send sign-in link' : 'Resend invite'}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => copyEmail(m)}><ClipboardCopy className="h-4 w-4" /> Copy email</DropdownMenuItem>
        <DropdownMenuSeparator />
        {m.status === 'active'
          ? <DropdownMenuItem onSelect={() => setMemberStatus(m, 'deactivated')} disabled={m.email === currentEmail}><Ban className="h-4 w-4" /> Deactivate</DropdownMenuItem>
          : <DropdownMenuItem onSelect={() => setMemberStatus(m, 'active')}><CheckCircle2 className="h-4 w-4" /> Reactivate</DropdownMenuItem>}
        <DropdownMenuItem onSelect={() => setRemoving(m)} disabled={m.email === currentEmail} className="text-[var(--error-text)] data-[highlighted]:bg-[var(--error-bg)] data-[highlighted]:text-[var(--error-text)]">
          <Trash2 className="h-4 w-4" /> {m.email === currentEmail ? 'Cannot remove yourself' : 'Remove from team'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const you = (m: Member) => m.email === currentEmail && <span className="ml-1.5 text-[11px] font-medium text-[var(--k-mute)]">(you)</span>

  return (
    <>
      <PageHero
        glyph="key"
        kicker="Settings · Team & access"
        title="Team & access"
        count={members ? stats.members : undefined}
        text="Who can sign in to the Lister, what each of the 3 roles can reach, and who still hasn't accepted their invite."
        actions={<>
          <button type="button" className="k-btn k-btn--y" onClick={() => setInvite(true)}><UserPlus className="h-4 w-4" aria-hidden /> Invite member</button>
          <button type="button" className="k-btn" onClick={exportCsv} disabled={!rows.length}><Download className="h-4 w-4" aria-hidden /> CSV</button>
          <button type="button" className="k-btn" onClick={load} disabled={!members}><RefreshCw className="h-4 w-4" aria-hidden /> Refresh</button>
          <HistoryButton area="users" title="User Panel history" />
        </>}
        art={members && members.length > 0 ? <MemberRing members={members} active={stats.active} pending={stats.pending} /> : undefined}
      />

      <StatStrip label="Team" items={[
        { value: v(stats.members), label: 'members' },
        { value: v(stats.active), label: 'active', tone: 'var(--k-green)' },
        { value: v(stats.admins), label: 'admins', tone: 'var(--k-tone-amber)' },
        { value: <span style={stats.pending ? { color: 'var(--k-rust)' } : undefined}>{v(stats.pending)}</span>, label: 'invites pending' },
        { value: v(stats.today), label: 'online today', tone: 'var(--k-tone-blue)' },
      ]} />

      <StickyTabs label="Team tabs" value={tab === 'roles' ? 'roles' : 'members'} onChange={setTab} items={[
        { id: 'members', label: 'Members', count: members ? stats.members : undefined },
        { id: 'roles', label: 'Roles & permissions', count: 3 },
      ]} />

      {tab === 'roles' && <RolesMatrix counts={stats.byRole} />}

      {tab !== 'roles' && (
        <section className="flex flex-col gap-3" aria-label="Members">
          {!mailOk && members && (
            <div className="k-row !items-start !bg-[var(--k-cream-3)] text-[12.5px]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--k-rust)]" /> <span>Invite emails are off — <code>GOOGLE_APPS_SCRIPT_EMAIL_URL</code> isn&rsquo;t set. Members are still added; tell them to sign in with Google.</span>
            </div>
          )}

          {/* ── filters ── */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="k-search min-w-0 flex-[1_1_240px]">
              <Search className="h-[15px] w-[15px] flex-none" aria-hidden />
              <input type="search" aria-label="Search members" value={q} onChange={e => setQ(e.target.value)} placeholder="Name, email or notes…" />
            </label>
            <select aria-label="Filter by role" value={role} onChange={e => setRole(e.target.value as '' | UserRole)} className={SELECT}><option value="">All roles</option>{(Object.keys(ROLE_LABEL) as UserRole[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
            <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value as typeof status)} className={SELECT}><option value="">All status</option><option value="active">Active</option><option value="pending">Awaiting login</option><option value="deactivated">Deactivated</option></select>
            <select aria-label="Filter by last active" value={active} onChange={e => setActive(e.target.value as typeof active)} className={SELECT}><option value="">All activity</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Layout" className="flex gap-1 rounded-[14px] border border-[var(--k-line-4)] bg-[var(--k-track)] p-1">
              {(['cards', 'table'] as const).map(l => (
                <button key={l} type="button" onClick={() => setLayout(l)} aria-pressed={layout === l} className={`k-tab capitalize ${layout === l || (l === 'cards' && layout !== 'table') ? 'on' : ''}`}>
                  {l === 'table' ? <LayoutList className="h-3.5 w-3.5" aria-hidden /> : <LayoutGrid className="h-3.5 w-3.5" aria-hidden />} {l}
                </button>
              ))}
            </div>
            <p className="m-0 ml-auto text-[12.5px] text-[var(--k-mute)]">Showing <b className="text-[var(--k-ink)]">{rows.length}</b> of {stats.members} members</p>
          </div>

          {error && <div className="k-panel"><EmptyState icon={<AlertTriangle className="h-6 w-6 text-[var(--error-text)]" />} title="Could not load the team" hint={error} action={<Button variant="secondary" onClick={load}>Try again</Button>} /></div>}
          {!members && !error && <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="k-card flex flex-col gap-3 p-4"><Skeleton width="44px" height="44px" borderRadius="999px" /><Skeleton width="60%" height="13px" /><Skeleton width="80%" height="10px" /></div>)}</div>}

          {/* ── cards ── */}
          {members && layout !== 'table' && (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
              {rows.map(m => (
                <div key={m.email} className={`k-card k-hl flex min-w-0 flex-col gap-2.5 p-3 sm:p-4 ${m.status === 'deactivated' ? 'opacity-70' : ''}`}
                  style={{ boxShadow: `inset 0 3px 0 ${m.status === 'deactivated' ? 'var(--k-line-hover)' : avatarColor(m.email)}, var(--k-shadow)` } as CSSProperties}>
                  <Link href={`/admin/users/${encodeURIComponent(m.email)}`} className="flex min-w-0 items-center gap-2.5 text-[var(--k-ink)] no-underline hover:text-[var(--k-ink)]">
                    <Avatar m={m} size={44} className="max-sm:!h-9 max-sm:!w-9" />
                    <span className="flex min-w-0 flex-col items-start gap-1">
                      <span className="text-[14px] font-extrabold leading-tight [overflow-wrap:anywhere]">{m.name || 'Unnamed'}{you(m)}</span>
                      <RolePill role={m.role} size="sm" />
                    </span>
                  </Link>
                  <span className="truncate text-[12px] text-[var(--k-mute)]" title={m.email}>{m.email}</span>
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><StatusPill m={m} size="sm" /><span className="text-[12px] text-[var(--k-mute)]" title={m.lastLogin}>{ago(m.lastLogin)}</span></span>
                  <span className="flex items-center gap-2 text-[11.5px] font-bold text-[var(--k-ink-3)]">
                    <ActivityBar count={m.logins30} width={64} /><span className="hidden sm:inline">sign-ins · 30 d</span>
                  </span>
                  <span className="hidden text-[12px] text-[var(--k-mute)] sm:block">Joined {fmtDate(m.addedAt)}{m.invitedBy && ` · by ${m.invitedBy}`}</span>
                  {m.notes && <p className="m-0 rounded-xl border border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-3 py-2 text-[12.5px] text-[var(--k-ink-3)]">{m.notes}</p>}
                  <span className="mt-auto flex items-center gap-1.5 pt-1">
                    <button type="button" onClick={() => setEditing(m)} className="k-btn !min-h-[36px] flex-1 !px-2 text-[12.5px] [@media(pointer:coarse)]:!min-h-[44px]"><Pencil className="h-3.5 w-3.5" aria-hidden /> Edit</button>
                    {rowMenu(m)}
                  </span>
                </div>
              ))}
              {stats.pending > 0 && status !== 'pending' && !q && !role && !active && (
                <div className="flex flex-col justify-center gap-2 rounded-[20px] border-[1.5px] border-dashed border-[var(--k-line-hover)] bg-[radial-gradient(120%_140%_at_50%_0%,var(--k-cream-3),var(--k-cream-4)_70%)] p-4">
                  <span className="text-[26px] font-extrabold leading-none">{stats.pending}</span>
                  <span className="text-[13px] font-bold">invite{stats.pending === 1 ? '' : 's'} waiting for a first sign-in</span>
                  <button type="button" className="k-btn self-start !min-h-[36px] text-[12.5px] [@media(pointer:coarse)]:!min-h-[44px]" onClick={() => setStatus('pending')}>Show them</button>
                </div>
              )}
              {!rows.length && <div className="col-span-full k-panel"><EmptyState icon={<Users className="h-6 w-6 text-[var(--k-brown)]" />} title="No members match" hint="Try a different search or filter." /></div>}
            </div>
          )}

          {/* ── table ── */}
          {members && layout === 'table' && (
            <div className="k-panel overflow-hidden !p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--k-line-2)] bg-[var(--k-cream-4)]">{['Member', 'Role', 'Status', 'Last active', '30-day activity', 'Invited by', 'Actions'].map((h, i) => <th key={h} className={`k-cap whitespace-nowrap px-4 py-3 ${i === 6 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map(m => (
                      <tr key={m.email} className={`border-b border-[var(--k-line-2)] transition-colors last:border-b-0 hover:bg-[var(--k-hover)] ${m.status === 'deactivated' ? 'opacity-60' : ''}`}>
                        <td className="px-4 py-3">
                          <Link href={`/admin/users/${encodeURIComponent(m.email)}`} className="flex items-center gap-3 text-[var(--k-ink)] hover:text-[var(--k-ink)]">
                            <Avatar m={m} size={40} />
                            <span className="min-w-0"><span className="block text-[14px] font-extrabold">{m.name || 'Unnamed'}{you(m)}</span><span className="block truncate text-[12px] text-[var(--k-mute)]">{m.email}</span></span>
                          </Link>
                        </td>
                        <td className="px-4 py-3"><RolePill role={m.role} /></td>
                        <td className="px-4 py-3"><StatusPill m={m} /></td>
                        <td className="whitespace-nowrap px-4 py-3" title={m.lastLogin}>{ago(m.lastLogin)}</td>
                        <td className="px-4 py-3"><ActivityBar count={m.logins30} /></td>
                        <td className="whitespace-nowrap px-4 py-3 text-[12.5px] text-[var(--k-mute)]">{m.invitedBy || '—'}</td>
                        <td className="px-2 py-3">
                          <div className="flex items-center justify-end gap-0.5">
                            <button type="button" onClick={() => copyEmail(m)} title="Copy email" aria-label={`Copy ${m.email}`} className="k-icon-btn"><ClipboardCopy className="h-4 w-4" /></button>
                            <button type="button" onClick={() => setEditing(m)} title="Edit" aria-label={`Edit ${m.name || m.email}`} className="k-icon-btn"><Pencil className="h-4 w-4" /></button>
                            {rowMenu(m)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.length && <EmptyState icon={<Users className="h-6 w-6 text-[var(--k-brown)]" />} title="No members match" hint="Try a different search or filter." />}
            </div>
          )}
        </section>
      )}

      {invite && (
        <InviteModal busy={busy === 'invite'} mailOk={mailOk} onClose={() => setInvite(false)}
          onSubmit={async (v: InviteValues) => {
            const j = await call('invite', { method: 'POST', body: JSON.stringify(v) })
            if (!j) return
            setInvite(false)
            if (j.mailed) show(`Invite emailed to ${v.email}`, { tone: 'success' })
            else show(`${v.name} added${v.status === 'active' && mailOk ? ' — the invite email was not sent' : ''}`, { tone: v.status === 'active' && mailOk ? 'error' : 'success' })
          }} />
      )}
      {editing && (
        <EditModal m={editing} me={editing.email === currentEmail} busy={busy === editing.email} onClose={() => setEditing(null)}
          onSubmit={async (v: EditValues) => { const j = await call(editing.email, { method: 'PATCH', body: JSON.stringify({ email: editing.email, ...v }) }, 'Member updated'); if (j) setEditing(null) }} />
      )}
      {removing && (
        <RemoveModal m={removing} busy={busy === removing.email} onClose={() => setRemoving(null)}
          onConfirm={async () => { const j = await call(removing.email, { method: 'DELETE', body: JSON.stringify({ email: removing.email }) }, 'Member removed'); if (j) setRemoving(null) }} />
      )}
    </>
  )
}

/** Ring geometry for the hero (viewBox 420×220, radius 82), first node at 12 o'clock. */
function ringNodes(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2
    return { x: 210 + Math.cos(a) * 82, y: 110 + Math.sin(a) * 82 }
  })
}
const RING_MAX = 16

/**
 * Hero art: every member as a node on one ring — signed-in members filled with their
 * photo or initials, invited-but-never-signed-in members dashed. Real people, real counts.
 * The centre label is HTML stacked over the SVG with grid, not absolute positioning.
 */
function MemberRing({ members, active, pending }: { members: Member[]; active: number; pending: number }) {
  const reduce = useReducedMotion()
  const shown = [...members].filter(m => m.status === 'active').sort((a, b) => Number(!!b.lastLogin) - Number(!!a.lastLogin)).slice(0, RING_MAX)
  const nodes = ringNodes(shown.length)
  return (
    <div className="grid w-full" role="img" aria-label={`${members.length} members: ${active} active, ${pending} invited and not signed in yet`}>
      <svg viewBox="0 0 420 220" className="col-start-1 row-start-1 block h-auto w-full" fill="none" aria-hidden="true">
        <defs><clipPath id="k-ring-av"><circle r="15.5" /></clipPath></defs>
        <ellipse cx="210" cy="110" rx="190" ry="104" fill="var(--k-y)" opacity=".16" />
        <circle cx="210" cy="110" r="82" stroke="var(--k-line-hover)" strokeWidth="1.4" strokeDasharray="2 5" />
        {shown.map((m, i) => {
          const { x, y } = nodes[i]
          const signedIn = !!m.lastLogin
          return (
            <motion.g key={m.email} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
              initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.38, delay: 0.3 + i * 0.06 }}>
              <circle r="17" fill={signedIn ? avatarColor(m.email) : 'var(--k-paper)'} stroke={signedIn ? 'var(--k-ink)' : 'var(--k-sand)'} strokeWidth="1.6" strokeDasharray={signedIn ? undefined : '3 3'} />
              {signedIn && m.picture
                ? <image href={m.picture} x="-15.5" y="-15.5" width="31" height="31" clipPath="url(#k-ring-av)" preserveAspectRatio="xMidYMid slice" />
                : <text textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="800" fill={signedIn ? '#FFFDF9' : 'var(--k-mute)'} fontFamily="var(--k-font)">{initials(m.name, m.email)}</text>}
            </motion.g>
          )
        })}
      </svg>
      <span className="col-start-1 row-start-1 flex flex-col items-center justify-center gap-0.5 self-center justify-self-center">
        <span className="text-[30px] font-extrabold leading-none">{members.length}</span>
        <span className="whitespace-nowrap text-[11px] font-bold text-[var(--k-ink-3)]">{active} active · {pending} invited</span>
      </span>
    </div>
  )
}
