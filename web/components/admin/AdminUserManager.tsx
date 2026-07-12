'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Trash2, Plus, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { Avatar } from '@/components/ui/Avatar'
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

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2'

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
      <div className="flex items-center justify-center gap-2 py-8 text-[var(--text-tertiary)]">
        <Spinner size={18} label="Loading team" />
        <span className="text-xs">Loading team…</span>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Unified member list — one aligned row per user on every breakpoint */}
      {users.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-primary)]">
          <EmptyState title="No team members" hint="Add the first team member below." />
        </div>
      ) : (
        <motion.ul
          variants={stagger.container}
          initial="hidden"
          animate="visible"
          className="overflow-hidden rounded-xl border border-[var(--border-primary)]"
          aria-label="Team members"
        >
          {users.map(u => {
            const rm = roleMeta(u.role)
            const isSelf = u.email.toLowerCase() === currentUserEmail.toLowerCase()
            return (
              <motion.li
                key={u.email}
                variants={stagger.item}
                className="flex min-h-[60px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border-soft)] px-3 py-2 last:border-b-0 sm:px-4"
              >
                {/* Identity */}
                <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                  <Avatar
                    fallback={(u.name || u.email).charAt(0).toUpperCase()}
                    alt=""
                    size={36}
                    className="ring-1 ring-[var(--border-primary)]"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{u.name}</p>
                      {isSelf && (
                        <span className="shrink-0 text-[11px] font-medium text-[var(--text-tertiary)]">(you)</span>
                      )}
                    </div>
                    <p className="truncate text-xs text-[var(--text-tertiary)]">{u.email}</p>
                  </div>
                </div>

                {/* Controls cluster — right-aligned on all breakpoints */}
                <div className="ml-auto flex shrink-0 items-center gap-1.5">
                  {isSelf || changingRole === u.email ? (
                    <Badge tone={rm.tone}>{rm.label}</Badge>
                  ) : (
                    <>
                      <label className="sr-only" htmlFor={`role-${u.email}`}>Role for {u.name}</label>
                      <Select
                        id={`role-${u.email}`}
                        value={u.role}
                        onChange={e => changeRole(u.email, e.target.value)}
                        className="w-28 text-xs font-medium sm:w-32"
                        style={{ paddingLeft: 10, paddingRight: 30, backgroundPosition: 'right 8px center' }}
                      >
                        {ROLES.map(ro => (
                          <option key={ro} value={ro}>{ROLE_META[ro].label}</option>
                        ))}
                      </Select>
                    </>
                  )}
                  {!isSelf && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(u)}
                      disabled={removing === u.email}
                      aria-label={`Remove ${u.name}`}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--error-bg)] hover:text-[var(--error-text)] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
                    >
                      {removing === u.email
                        ? <Spinner size={14} label={`Removing ${u.name}`} />
                        : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  )}
                </div>
              </motion.li>
            )
          })}
        </motion.ul>
      )}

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
          type="button"
          onClick={() => setShowAdd(true)}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] px-4 text-xs font-semibold text-[var(--text-link)] transition-colors hover:bg-[var(--brand-tint)] ${focusRing}`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add team member
        </button>
      )}

      {/* Remove confirm modal */}
      <Modal
        open={!!confirmRemove}
        onClose={() => setConfirmRemove(null)}
        title="Remove team member?"
        width={400}
      >
        <p className="mb-6 text-sm text-[var(--text-secondary)]">
          <strong className="text-[var(--text-primary)]">{confirmRemove?.name}</strong> ({confirmRemove?.email}) will lose access immediately.
        </p>
        <div className="flex justify-end gap-3">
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
      className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-page-alt)] p-3 sm:p-4"
    >
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-link)]">Add team member</p>

      {/* Compact aligned grid — single row on desktop, 2-up on tablet, stacked on phones */}
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[1.1fr_1.4fr_7.5rem_1.2fr_auto] lg:items-end">
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]" htmlFor="add-name">Full name</label>
          <Input id="add-name" placeholder="Jane Doe" value={form.name} onChange={set('name')} required />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]" htmlFor="add-email">Email</label>
          <Input id="add-email" placeholder="jane@saadaa.in" type="email" value={form.email} onChange={set('email')} required />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]" htmlFor="add-role">Role</label>
          <Select id="add-role" value={form.role} onChange={set('role')}>
            {ROLES.map(r => <option key={r} value={r}>{ROLE_META[r].label}</option>)}
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]" htmlFor="add-password">Password</label>
          <div className="relative">
            <Input
              id="add-password"
              placeholder="Min 6 characters"
              type={showPw ? 'text' : 'password'}
              value={form.password}
              onChange={set('password')}
              className="pr-11"
              required
            />
            <button
              type="button"
              aria-label={showPw ? 'Hide password' : 'Show password'}
              onClick={() => setShowPw(v => !v)}
              className={`absolute right-0.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] ${focusRing}`}
            >
              {showPw
                ? <EyeOff className="h-4 w-4" aria-hidden="true" />
                : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={saving}>
            Add member
          </Button>
        </div>
      </div>

      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-2 text-xs text-[var(--error-text)]"
            role="alert"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </motion.form>
  )
}
