'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { stagger } from '@/lib/motion'

interface User {
  email: string
  name: string
  role: string
  position: number
}

type BadgeTone = 'default' | 'info' | 'warning' | 'success' | 'error'

const ROLE_META: Record<string, { label: string; tone: BadgeTone }> = {
  admin:    { label: 'Admin',    tone: 'warning' },
  uploader: { label: 'Uploader', tone: 'info'    },
  graphic:  { label: 'Graphic',  tone: 'default' },
}

const ROLES = ['admin', 'uploader', 'graphic'] as const

export default function AdminUserManager({ currentUserEmail }: { currentUserEmail: string }) {
  const { show } = useToast()
  const [users, setUsers]               = useState<User[]>([])
  const [loading, setLoading]           = useState(true)
  const [removing, setRemoving]         = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<User | null>(null)
  const [changingRole, setChangingRole] = useState<string | null>(null)
  const [showAdd, setShowAdd]           = useState(false)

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
    setConfirmRemove(null)
    try {
      await fetch('/api/admin/users', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      await loadUsers()
      show('Team member removed', { tone: 'success' })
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
      show('Role updated', { tone: 'success' })
    } finally {
      setChangingRole(null)
    }
  }

  const roleMeta = (role: string) => ROLE_META[role] ?? ROLE_META.uploader

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8 gap-2" style={{ color: 'var(--text3)' }}>
        <Spinner size={18} label="Loading team" />
        <span className="text-xs">Loading team…</span>
      </div>
    )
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
          <motion.tbody variants={stagger.container} initial="hidden" animate="visible">
            {users.length === 0 ? (
              <tr>
                <td colSpan={4}>
                  <EmptyState title="No team members" hint="Add the first team member below." />
                </td>
              </tr>
            ) : users.map(u => {
              const rm = roleMeta(u.role)
              const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase()
              return (
                <motion.tr key={u.email} variants={stagger.item} className="border-t" style={{ borderColor: 'var(--border)' }}>
                  <td className="px-3 py-2.5 font-semibold text-xs whitespace-nowrap" style={{ color: 'var(--text)' }}>{u.name}</td>
                  <td className="px-3 py-2.5 text-xs" style={{ color: 'var(--text2)' }}>{u.email}</td>
                  <td className="px-3 py-2.5">
                    {isSelf || changingRole === u.email ? (
                      <Badge tone={rm.tone}>{rm.label}</Badge>
                    ) : (
                      <Select
                        value={u.role}
                        onChange={e => changeRole(u.email, e.target.value)}
                        aria-label={`Role for ${u.name}`}
                        className="text-xs py-0.5 min-h-0"
                        style={{ paddingTop: 2, paddingBottom: 2 }}
                      >
                        {ROLES.map(ro => (
                          <option key={ro} value={ro}>{ROLE_META[ro].label}</option>
                        ))}
                      </Select>
                    )}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {!isSelf && (
                      <Button
                        variant="danger"
                        size="sm"
                        loading={removing === u.email}
                        onClick={() => setConfirmRemove(u)}
                      >
                        Remove
                      </Button>
                    )}
                  </td>
                </motion.tr>
              )
            })}
          </motion.tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <AnimatePresence>
        <motion.div className="sm:hidden space-y-2" variants={stagger.container} initial="hidden" animate="visible">
          {users.length === 0 ? (
            <EmptyState title="No team members" hint="Add the first team member below." />
          ) : users.map(u => {
            const rm = roleMeta(u.role)
            const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase()
            return (
              <motion.div key={u.email} variants={stagger.item} className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--surface2)' }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{u.name}</p>
                    <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text3)' }}>{u.email}</p>
                  </div>
                  {isSelf || changingRole === u.email ? (
                    <Badge tone={rm.tone}>{rm.label}</Badge>
                  ) : (
                    <Select
                      value={u.role}
                      onChange={e => changeRole(u.email, e.target.value)}
                      aria-label={`Role for ${u.name}`}
                      className="text-xs py-0.5 min-h-0 flex-shrink-0"
                      style={{ paddingTop: 2, paddingBottom: 2, maxWidth: 110 }}
                    >
                      {ROLES.map(ro => (
                        <option key={ro} value={ro}>{ROLE_META[ro].label}</option>
                      ))}
                    </Select>
                  )}
                </div>
                {!isSelf && (
                  <div className="flex justify-end">
                    <Button
                      variant="danger"
                      size="sm"
                      loading={removing === u.email}
                      onClick={() => setConfirmRemove(u)}
                    >
                      Remove
                    </Button>
                  </div>
                )}
              </motion.div>
            )
          })}
        </motion.div>
      </AnimatePresence>

      {/* Add user toggle */}
      {showAdd ? (
        <AddUserForm
          onSuccess={() => {
            setShowAdd(false)
            loadUsers()
            show('Team member added', { tone: 'success' })
          }}
          onCancel={() => setShowAdd(false)}
        />
      ) : (
        <button
          onClick={() => setShowAdd(true)}
          className="w-full py-2.5 rounded-xl border-2 border-dashed text-xs font-semibold transition hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ borderColor: 'var(--border2)', color: 'var(--brand-primary)' }}
        >
          + Add team member
        </button>
      )}

      {/* Remove confirm modal */}
      <Modal
        open={!!confirmRemove}
        onClose={() => setConfirmRemove(null)}
        title="Remove team member?"
        width={400}
      >
        <p className="text-sm mb-6" style={{ color: 'var(--text2)' }}>
          <strong style={{ color: 'var(--text)' }}>{confirmRemove?.name}</strong> ({confirmRemove?.email}) will lose access immediately.
        </p>
        <div className="flex gap-3 justify-end">
          <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={removing === confirmRemove?.email}
            onClick={() => confirmRemove && removeUser(confirmRemove.email)}
          >
            Remove
          </Button>
        </div>
      </Modal>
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
    <motion.form
      onSubmit={submit}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
      className="rounded-xl border p-4 space-y-3"
      style={{ background: 'var(--accent-soft)', borderColor: 'var(--border)' }}
    >
      <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--brand-primary)' }}>Add Team Member</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-medium mb-1" htmlFor="add-name" style={{ color: 'var(--text-secondary)' }}>Full name</label>
          <Input id="add-name" placeholder="Jane Doe" value={form.name} onChange={set('name')} required />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1" htmlFor="add-email" style={{ color: 'var(--text-secondary)' }}>Email</label>
          <Input id="add-email" placeholder="jane@saadaa.in" type="email" value={form.email} onChange={set('email')} required />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-medium mb-1" htmlFor="add-role" style={{ color: 'var(--text-secondary)' }}>Role</label>
          <Select id="add-role" value={form.role} onChange={set('role')}>
            {ROLES.map(r => <option key={r} value={r}>{ROLE_META[r].label}</option>)}
          </Select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1" htmlFor="add-password" style={{ color: 'var(--text-secondary)' }}>Password</label>
          <div className="relative">
            <Input
              id="add-password"
              placeholder="Min 6 characters"
              type={showPw ? 'text' : 'password'}
              value={form.password}
              onChange={set('password')}
              className="pr-9"
              required
            />
            <button
              type="button"
              aria-label={showPw ? 'Hide password' : 'Show password'}
              onClick={() => setShowPw(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 opacity-50 hover:opacity-100 transition-opacity focus-visible:outline-none"
              style={{ color: 'var(--text2)', lineHeight: 0 }}
            >
              {showPw ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                  <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="text-xs"
            style={{ color: 'var(--error-text)' }}
            role="alert"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="flex gap-2 justify-end">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="sm" loading={saving}>
          Add Member
        </Button>
      </div>
    </motion.form>
  )
}
