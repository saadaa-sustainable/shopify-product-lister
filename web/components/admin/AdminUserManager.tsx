'use client'

import { useState, useEffect } from 'react'

interface User {
  email: string
  name: string
  role: string
  position: number
}

const ROLE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  admin:    { label: 'Admin',    color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
  uploader: { label: 'Uploader', color: '#0369a1', bg: 'rgba(3,105,161,0.12)'  },
  graphic:  { label: 'Graphic',  color: '#b45309', bg: 'rgba(180,83,9,0.12)'   },
}

const ROLES = ['admin', 'uploader', 'graphic'] as const

export default function AdminUserManager({ currentUserEmail }: { currentUserEmail: string }) {
  const [users, setUsers]       = useState<User[]>([])
  const [loading, setLoading]   = useState(true)
  const [removing, setRemoving] = useState<string | null>(null)
  const [changingRole, setChangingRole] = useState<string | null>(null)
  const [showAdd, setShowAdd]   = useState(false)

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
    if (!confirm(`Remove ${email} from the team?`)) return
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
    return <div className="text-xs py-4 text-center" style={{ color: 'var(--text3)' }}>Loading team…</div>
  }

  return (
    <div className="space-y-3">
      {/* Desktop table */}
      <div className="hidden sm:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
        <table className="w-full text-sm" style={{ minWidth: '440px' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              {['Name', 'Email', 'Role', ''].map(h => (
                <th key={h} className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map(u => {
              const r = rl(u.role)
              const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase()
              return (
                <tr key={u.email} className="border-t" style={{ borderColor: 'var(--border)' }}>
                  <td className="px-3 py-2.5 font-semibold text-xs whitespace-nowrap" style={{ color: 'var(--text)' }}>{u.name}</td>
                  <td className="px-3 py-2.5 text-xs" style={{ color: 'var(--text2)' }}>{u.email}</td>
                  <td className="px-3 py-2.5">
                    <select
                      value={u.role}
                      disabled={isSelf || changingRole === u.email}
                      onChange={e => changeRole(u.email, e.target.value)}
                      className="text-xs font-semibold px-2 py-0.5 rounded-full border-0 appearance-none cursor-pointer"
                      style={{ color: r.color, background: r.bg }}
                    >
                      {ROLES.map(ro => <option key={ro} value={ro}>{ROLE_LABELS[ro].label}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {!isSelf && (
                      <button
                        onClick={() => removeUser(u.email)}
                        disabled={removing === u.email}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-70 disabled:opacity-40"
                        style={{ borderColor: 'rgba(220,38,38,0.3)', color: '#dc2626', background: 'rgba(220,38,38,0.05)' }}
                      >
                        {removing === u.email ? '…' : 'Remove'}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-2">
        {users.map(u => {
          const r = rl(u.role)
          const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase()
          return (
            <div key={u.email} className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--surface2)' }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{u.name}</p>
                  <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text3)' }}>{u.email}</p>
                </div>
                <select
                  value={u.role}
                  disabled={isSelf || changingRole === u.email}
                  onChange={e => changeRole(u.email, e.target.value)}
                  className="text-xs font-semibold px-2 py-0.5 rounded-full border-0 appearance-none flex-shrink-0"
                  style={{ color: r.color, background: r.bg }}
                >
                  {ROLES.map(ro => <option key={ro} value={ro}>{ROLE_LABELS[ro].label}</option>)}
                </select>
              </div>
              {!isSelf && (
                <div className="flex justify-end">
                  <button
                    onClick={() => removeUser(u.email)}
                    disabled={removing === u.email}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-70"
                    style={{ borderColor: 'rgba(220,38,38,0.3)', color: '#dc2626', background: 'rgba(220,38,38,0.05)' }}
                  >
                    {removing === u.email ? 'Removing…' : 'Remove'}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Add user */}
      {showAdd ? (
        <AddUserForm onSuccess={() => { setShowAdd(false); loadUsers() }} onCancel={() => setShowAdd(false)} />
      ) : (
        <button
          onClick={() => setShowAdd(true)}
          className="w-full py-2.5 rounded-xl border-2 border-dashed text-xs font-semibold transition hover:opacity-70"
          style={{ borderColor: 'var(--border2)', color: 'var(--accent)' }}
        >
          + Add team member
        </button>
      )}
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

  const inputClass = "w-full px-3 py-2 rounded-xl border text-sm transition-all"
  const inputStyle = { background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text)', outline: 'none' }

  return (
    <form onSubmit={submit} className="rounded-xl border p-4 space-y-3" style={{ background: 'var(--accent-soft)', borderColor: 'rgba(99,102,241,0.25)' }}>
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--accent)' }}>Add Team Member</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input placeholder="Full name" value={form.name} onChange={set('name')} className={inputClass} style={inputStyle} required />
        <input placeholder="Email" type="email" value={form.email} onChange={set('email')} className={inputClass} style={inputStyle} required />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select value={form.role} onChange={set('role')} className={inputClass} style={inputStyle}>
          {ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r].label}</option>)}
        </select>
        <div className="relative">
          <input
            placeholder="Password (min 6 chars)"
            type={showPw ? 'text' : 'password'}
            value={form.password}
            onChange={set('password')}
            className={`${inputClass} pr-9`}
            style={inputStyle}
            required
          />
          <button type="button" onClick={() => setShowPw(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-sm opacity-50 hover:opacity-100">
            {showPw ? '🙈' : '👁'}
          </button>
        </div>
      </div>

      {error && <p className="text-xs" style={{ color: '#dc2626' }}>{error}</p>}

      <div className="flex gap-2">
        <button type="submit" disabled={saving}
          className="flex-1 py-2 rounded-xl text-sm font-semibold transition disabled:opacity-50"
          style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}>
          {saving ? 'Adding…' : 'Add Member'}
        </button>
        <button type="button" onClick={onCancel}
          className="px-4 py-2 rounded-xl text-sm font-semibold border transition hover:opacity-70"
          style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>
          Cancel
        </button>
      </div>
    </form>
  )
}
