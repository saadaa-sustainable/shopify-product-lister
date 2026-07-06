'use client'

import { useState, useEffect } from 'react'
import { AnimatePresence } from 'framer-motion'
import { m, stagger, listItem, fadeScale } from '@/lib/motion'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { IconUsers, IconTrash, IconPlus, IconLoader } from '@/components/ui/icons'

interface User {
  email: string
  name: string
  role: string
  position: number
}

const ROLE_LABELS: Record<string, { label: string; fg: string; bg: string }> = {
  admin:    { label: 'Admin',    fg: 'var(--accent-text)',  bg: 'var(--accent-soft)' },
  uploader: { label: 'Uploader', fg: 'var(--info-text)',    bg: 'var(--info-bg)'     },
  graphic:  { label: 'Graphic',  fg: 'var(--warning-text)', bg: 'var(--warning-bg)'  },
}

const ROLES = ['admin', 'uploader', 'graphic'] as const

export default function AdminUserManager({ currentUserEmail }: { currentUserEmail: string }) {
  const [users, setUsers]       = useState<User[]>([])
  const [loading, setLoading]   = useState(true)
  const [removing, setRemoving] = useState<string | null>(null)
  const [changingRole, setChangingRole] = useState<string | null>(null)
  const [showAdd, setShowAdd]   = useState(false)
  /** Email whose removal is awaiting explicit confirmation. */
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)

  async function loadUsers() {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/users')
      const data = await res.json()
      setUsers(data.users ?? [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadUsers() }, [])

  async function removeUser(email: string) {
    setRemoving(email)
    try {
      await fetch('/api/admin/users', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      await loadUsers()
    } finally {
      setRemoving(null)
    }
  }

  async function changeRole(email: string, role: string) {
    setChangingRole(email)
    try {
      await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role }),
      })
      await loadUsers()
    } finally {
      setChangingRole(null)
    }
  }

  const rl = (role: string) => ROLE_LABELS[role] ?? ROLE_LABELS.uploader

  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true">
        <div className="skeleton h-9 w-full" />
        <div className="skeleton h-9 w-full" />
        <div className="skeleton h-9 w-2/3" />
      </div>
    )
  }

  const pendingUser = confirmRemove ? users.find(u => u.email === confirmRemove) : undefined
  const remaining = Math.max(users.length - 1, 0)

  return (
    <div className="space-y-3">
      {users.length === 0 ? (
        /* Empty state — never blank */
        <div className="py-8 flex flex-col items-center gap-2 text-center">
          <span style={{ color: 'var(--text-tertiary)' }}><IconUsers size={22} /></span>
          <p className="microlabel">No team members</p>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Add your first team member below.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
            <table className="w-full text-sm" style={{ minWidth: '440px' }}>
              <thead>
                <tr style={{ background: 'var(--bg-muted)' }}>
                  {['Name', 'Email', 'Role', ''].map((h, i) => (
                    <th key={i} className="microlabel px-3 py-2.5 text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <m.tbody variants={stagger(0.04)} initial="hidden" animate="visible">
                {users.map(u => {
                  const r = rl(u.role)
                  const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase()
                  return (
                    <m.tr key={u.email} variants={listItem} className="border-t" style={{ borderColor: 'var(--border-soft)' }}>
                      <td className="px-3 py-2.5 font-semibold text-xs whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{u.name}</td>
                      <td className="mono-num px-3 py-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>{u.email}</td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5">
                          <select
                            value={u.role}
                            disabled={isSelf || changingRole === u.email}
                            onChange={e => changeRole(u.email, e.target.value)}
                            className="text-xs font-semibold px-2 py-0.5 rounded-md border-0 appearance-none cursor-pointer"
                            style={{ color: r.fg, background: r.bg }}
                          >
                            {ROLES.map(ro => <option key={ro} value={ro}>{ROLE_LABELS[ro].label}</option>)}
                          </select>
                          {changingRole === u.email && (
                            <span className="spin inline-flex" style={{ color: 'var(--accent-text)' }}>
                              <IconLoader size={11} />
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {!isSelf && (
                          <button
                            onClick={() => setConfirmRemove(u.email)}
                            disabled={removing === u.email}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-80 disabled:opacity-40"
                            style={{ borderColor: 'var(--error-bg)', color: 'var(--error-text)', background: 'var(--error-bg)' }}
                          >
                            {removing === u.email
                              ? <span className="spin inline-flex"><IconLoader size={11} /></span>
                              : <IconTrash size={11} />}
                            Remove
                          </button>
                        )}
                      </td>
                    </m.tr>
                  )
                })}
              </m.tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <m.div className="sm:hidden space-y-2" variants={stagger(0.05)} initial="hidden" animate="visible">
            {users.map(u => {
              const r = rl(u.role)
              const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase()
              return (
                <m.div key={u.email} variants={listItem} className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate" style={{ color: 'var(--text-primary)' }}>{u.name}</p>
                      <p className="mono-num text-xs truncate mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{u.email}</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 flex-shrink-0">
                      <select
                        value={u.role}
                        disabled={isSelf || changingRole === u.email}
                        onChange={e => changeRole(u.email, e.target.value)}
                        className="text-xs font-semibold px-2 py-0.5 rounded-md border-0 appearance-none"
                        style={{ color: r.fg, background: r.bg }}
                      >
                        {ROLES.map(ro => <option key={ro} value={ro}>{ROLE_LABELS[ro].label}</option>)}
                      </select>
                      {changingRole === u.email && (
                        <span className="spin inline-flex" style={{ color: 'var(--accent-text)' }}>
                          <IconLoader size={11} />
                        </span>
                      )}
                    </span>
                  </div>
                  {!isSelf && (
                    <div className="flex justify-end">
                      <button
                        onClick={() => setConfirmRemove(u.email)}
                        disabled={removing === u.email}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-80 disabled:opacity-40"
                        style={{ borderColor: 'var(--error-bg)', color: 'var(--error-text)', background: 'var(--error-bg)' }}
                      >
                        {removing === u.email
                          ? <span className="spin inline-flex"><IconLoader size={11} /></span>
                          : <IconTrash size={11} />}
                        {removing === u.email ? 'Removing…' : 'Remove'}
                      </button>
                    </div>
                  )}
                </m.div>
              )
            })}
          </m.div>
        </>
      )}

      {/* Add user */}
      <AnimatePresence initial={false} mode="wait">
        {showAdd ? (
          <m.div
            key="add-form"
            variants={fadeScale}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0, scale: 0.97 }}
          >
            <AddUserForm onSuccess={() => { setShowAdd(false); loadUsers() }} onCancel={() => setShowAdd(false)} />
          </m.div>
        ) : (
          <m.div
            key="add-button"
            variants={fadeScale}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0, scale: 0.97 }}
          >
            <button
              onClick={() => setShowAdd(true)}
              className="w-full py-2.5 rounded-xl border-2 border-dashed text-xs font-semibold transition hover:opacity-80 inline-flex items-center justify-center gap-1.5"
              style={{ borderColor: 'var(--border-mid)', color: 'var(--accent-text)' }}
            >
              <IconPlus size={13} /> Add team member
            </button>
          </m.div>
        )}
      </AnimatePresence>

      {/* Confirm gate — user removal is destructive */}
      <ConfirmDialog
        open={confirmRemove !== null}
        title={`Remove ${pendingUser?.name ?? confirmRemove ?? ''} from the team?`}
        message="Deletes this login from the team sheet. They will no longer be able to sign in."
        details={confirmRemove ? [
          confirmRemove,
          `Role: ${rl(pendingUser?.role ?? 'uploader').label}`,
          `${remaining} team member${remaining === 1 ? '' : 's'} will remain`,
        ] : []}
        confirmLabel="Remove user"
        danger
        loading={confirmRemove !== null && removing === confirmRemove}
        onConfirm={() => {
          const email = confirmRemove
          if (!email) return
          removeUser(email).finally(() => setConfirmRemove(null))
        }}
        onCancel={() => setConfirmRemove(null)}
      />
    </div>
  )
}

function AddUserForm({ onSuccess, onCancel }: { onSuccess: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ name: '', email: '', role: 'uploader', password: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const [showPw, setShowPw] = useState(false)

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name || !form.email || !form.password) { setError('All fields required'); return }
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Failed'); return }
      onSuccess()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-xl p-4 space-y-3"
      style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-ring)' }}
    >
      <p className="microlabel" style={{ color: 'var(--accent-text)' }}>Add team member</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input placeholder="Full name" value={form.name} onChange={set('name')} className="input text-sm" required />
        <input placeholder="Email" type="email" value={form.email} onChange={set('email')} className="input text-sm" required />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select value={form.role} onChange={set('role')} className="input text-sm cursor-pointer">
          {ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r].label}</option>)}
        </select>
        <div className="relative">
          <input
            placeholder="Password (min 6 chars)"
            type={showPw ? 'text' : 'password'}
            value={form.password}
            onChange={set('password')}
            className="input text-sm pr-14"
            required
          />
          <button
            type="button"
            onClick={() => setShowPw(v => !v)}
            className="microlabel absolute right-3 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 transition-opacity"
          >
            {showPw ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {error && <span className="tag tag-error">{error}</span>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="btn-primary flex-1 text-sm inline-flex items-center justify-center gap-2"
        >
          {saving && <span className="spin inline-flex"><IconLoader size={13} /></span>}
          {saving ? 'Adding…' : 'Add member'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary text-sm px-4">
          Cancel
        </button>
      </div>
    </form>
  )
}
