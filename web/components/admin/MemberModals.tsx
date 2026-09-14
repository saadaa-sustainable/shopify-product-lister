'use client'

import { useState } from 'react'
import { UserPlus, Pencil, X, ShieldCheck, CheckCircle2, Trash2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import type { UserRole } from '@/lib/auth'
import { navItemsForRole, NAV_ITEMS } from '@/lib/nav-items'
import { type Member, ROLE_LABEL, ROLE_BLURB } from '@/lib/member-view'
import type { MemberStatus } from '@/lib/user-store'
import { Avatar, RolePill, FIELD, LABEL } from './member-ui'

const ROLES = Object.keys(ROLE_LABEL) as UserRole[]

/** Header row shared by both modals: icon, title, subject, close. */
function Head({ icon, title, sub, onClose }: { icon: React.ReactNode; title: string; sub?: string; onClose: () => void }) {
  return (
    <div className="-mx-6 -mt-6 mb-5 flex items-center justify-between gap-3 border-b border-[var(--border-soft)] px-6 py-4">
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-[var(--text-primary)]">{icon}</span>
        <h2 className="truncate font-display text-[20px] font-bold text-[var(--text-primary)]">{title}</h2>
        {sub && <span className="hidden truncate text-[13px] text-[var(--text-tertiary)] sm:inline">{sub}</span>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]"><X className="h-4 w-4" /></button>
    </div>
  )
}

/** The preview card at the top of both modals — what the member row will look like. */
function Preview({ m, role }: { m: Pick<Member, 'name' | 'email' | 'picture' | 'lastLogin'>; role: UserRole }) {
  return (
    <div className="mb-5 flex items-center gap-4 rounded-2xl border border-[var(--border-primary)] bg-gradient-to-br from-[var(--bg-page-alt)] to-[var(--bg-white)] p-4">
      {m.email
        ? <Avatar m={m} size={64} />
        : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-violet)] text-2xl font-bold text-white">?</span>}
      <div className="min-w-0">
        <div className="truncate text-[17px] font-bold text-[var(--text-primary)]">{m.name || 'New member'}</div>
        <div className="truncate text-[13px] text-[var(--text-tertiary)]">{m.email || 'Pending email'}</div>
        <div className="mt-1.5"><RolePill role={role} size="sm" /></div>
      </div>
    </div>
  )
}

function RoleHint({ role }: { role: UserRole }) {
  const n = navItemsForRole(role).length
  return (
    <p className="flex items-start gap-2 rounded-xl border border-[var(--success-mid)]/30 bg-[var(--success-bg)]/60 px-3.5 py-2.5 text-[13px] text-[var(--text-secondary)]">
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success-text)]" />
      <span><b className="text-[var(--text-primary)]">{ROLE_LABEL[role]}</b> grants {n}/{NAV_ITEMS.length} pages · {ROLE_BLURB[role]}</span>
    </p>
  )
}

function RoleStatus({ role, status, onRole, onStatus, lockStatus }: { role: UserRole; status: MemberStatus; onRole: (r: UserRole) => void; onStatus: (s: MemberStatus) => void; lockStatus?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block"><span className={LABEL}>Role <span className="text-[var(--error-text)]">*</span></span>
        <select value={role} onChange={e => onRole(e.target.value as UserRole)} className={FIELD}>{ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
      </label>
      <label className="block"><span className={LABEL}>Status</span>
        <select value={status} onChange={e => onStatus(e.target.value as MemberStatus)} className={FIELD} disabled={!!lockStatus} title={lockStatus}>
          <option value="active">Active</option><option value="deactivated">Deactivated</option>
        </select>
      </label>
    </div>
  )
}

export interface InviteValues { email: string; name: string; role: UserRole; status: MemberStatus; notes: string }

export function InviteModal({ busy, mailOk, onClose, onSubmit }: { busy: boolean; mailOk: boolean; onClose: () => void; onSubmit: (v: InviteValues) => void }) {
  const [v, setV] = useState<InviteValues>({ email: '', name: '', role: 'uploader', status: 'active', notes: '' })
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email) && v.name.trim()
  return (
    <Modal open onClose={onClose} width={720}>
      <Head icon={<UserPlus className="h-5 w-5" />} title="Invite new member" onClose={onClose} />
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (valid) onSubmit({ ...v, email: v.email.trim().toLowerCase(), name: v.name.trim(), notes: v.notes.trim() }) }}>
        <Preview m={{ name: v.name, email: v.email, picture: '', lastLogin: '' }} role={v.role} />
        <label className="block"><span className={LABEL}>Email <span className="text-[var(--error-text)]">*</span></span>
          <input autoFocus type="email" value={v.email} onChange={e => setV({ ...v, email: e.target.value })} placeholder="name@saadaa.in" className={FIELD} /></label>
        <label className="block"><span className={LABEL}>Name</span>
          <input value={v.name} onChange={e => setV({ ...v, name: e.target.value })} placeholder="Full name" className={FIELD} /></label>
        <RoleStatus role={v.role} status={v.status} onRole={role => setV({ ...v, role })} onStatus={status => setV({ ...v, status })} />
        <RoleHint role={v.role} />
        <label className="block"><span className={LABEL}>Notes</span>
          <textarea rows={3} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} placeholder="Anything the next admin should know (department, contract end, etc.)" className={FIELD} /></label>
        {!mailOk && <p className="rounded-xl bg-[var(--warning-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--warning-text)]">Email isn&rsquo;t configured, so no invite will be sent — they can still sign in with Google once added.</p>}
        <div className="-mx-6 -mb-6 mt-2 flex justify-end gap-2 border-t border-[var(--border-soft)] px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!valid || busy}>{busy ? <Spinner /> : <UserPlus className="h-4 w-4" />} {mailOk && v.status === 'active' ? 'Send Invite' : 'Add member'}</Button>
        </div>
      </form>
    </Modal>
  )
}

export interface EditValues { name: string; role: UserRole; status: MemberStatus; notes: string; reason: string }

export function EditModal({ m, me, busy, onClose, onSubmit }: { m: Member; me: boolean; busy: boolean; onClose: () => void; onSubmit: (v: EditValues) => void }) {
  const [v, setV] = useState<EditValues>({ name: m.name, role: m.role, status: m.status, notes: m.notes, reason: '' })
  const changed = v.name.trim() !== m.name || v.role !== m.role || v.status !== m.status || v.notes.trim() !== m.notes
  const valid = v.name.trim() && v.reason.trim() && changed
  return (
    <Modal open onClose={onClose} width={720}>
      <Head icon={<Pencil className="h-5 w-5" />} title="Edit member" sub={m.email} onClose={onClose} />
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (valid) onSubmit({ ...v, name: v.name.trim(), notes: v.notes.trim(), reason: v.reason.trim() }) }}>
        <Preview m={{ ...m, name: v.name }} role={v.role} />
        <label className="block"><span className={LABEL}>Email <span className="text-[var(--error-text)]">*</span></span>
          <input value={m.email} readOnly className={FIELD + ' cursor-not-allowed bg-[var(--bg-page-alt)] text-[var(--text-secondary)]'} title="The email is the Google account they sign in with. Remove and re-invite to change it." /></label>
        <label className="block"><span className={LABEL}>Name</span>
          <input autoFocus value={v.name} onChange={e => setV({ ...v, name: e.target.value })} className={FIELD} /></label>
        <RoleStatus role={v.role} status={v.status} onRole={role => setV({ ...v, role })} onStatus={status => setV({ ...v, status })}
          lockStatus={me ? 'You cannot deactivate yourself' : undefined} />
        {me && v.role !== m.role && <p className="text-[12px] text-[var(--error-text)]">You cannot change your own role.</p>}
        <RoleHint role={v.role} />
        <label className="block"><span className={LABEL}>Notes</span>
          <textarea rows={3} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} placeholder="Anything the next admin should know" className={FIELD} /></label>
        <label className="block"><span className={LABEL}>Reason for this change <span className="text-[var(--error-text)]">*</span></span>
          <input value={v.reason} onChange={e => setV({ ...v, reason: e.target.value })} placeholder="Goes into the audit log" className={FIELD} /></label>
        <div className="-mx-6 -mb-6 mt-2 flex justify-end gap-2 border-t border-[var(--border-soft)] px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={!valid || busy || (me && v.role !== m.role)}>{busy ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />} Save Changes</Button>
        </div>
      </form>
    </Modal>
  )
}

export function RemoveModal({ m, busy, onClose, onConfirm }: { m: Member; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  return (
    <Modal open onClose={onClose} title={`Remove ${m.name || m.email}?`}>
      <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
        They lose access on their next request. Their Google account is untouched — they just aren&rsquo;t on the list any more.
        Prefer <b>Deactivate</b> if you want to keep the record.
      </p>
      <div className="mt-5 flex gap-2">
        <Button variant="danger" disabled={busy} onClick={onConfirm}>{busy ? <Spinner /> : <Trash2 className="h-4 w-4" />} Remove</Button>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  )
}
