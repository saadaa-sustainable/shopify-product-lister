'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { useToast } from '@/components/ui/Toast'
import { stagger } from '@/lib/motion'

interface UserRecord {
  email: string
  name: string
  role: string
  password: string
}

type BadgeTone = 'default' | 'info' | 'warning' | 'success' | 'error'

const ROLE_META: Record<string, { label: string; tone: BadgeTone }> = {
  admin:    { label: 'Admin',    tone: 'warning' },
  uploader: { label: 'Uploader', tone: 'info'    },
  graphic:  { label: 'Graphic',  tone: 'default' },
}

// SVG eye icons — accessible, no emoji
function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    )
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export default function AdminCredentials({ users }: { users: UserRecord[] }) {
  const { show } = useToast()
  const [showPw, setShowPw]     = useState<Record<string, boolean>>({})
  const [editing, setEditing]   = useState<Record<string, string>>({})
  const [saving, setSaving]     = useState<string | null>(null)
  const [error, setError]       = useState<Record<string, string>>({})
  const [pwOverrides, setPwOverrides] = useState<Record<string, string>>({})

  function toggleShow(email: string) {
    setShowPw(s => ({ ...s, [email]: !s[email] }))
  }

  function startEdit(email: string) {
    const current = pwOverrides[email] ?? users.find(u => u.email === email)?.password ?? ''
    setEditing(e => ({ ...e, [email]: current }))
    setError(er => ({ ...er, [email]: '' }))
  }

  function cancelEdit(email: string) {
    setEditing(e => { const n = { ...e }; delete n[email]; return n })
    setError(er => { const n = { ...er }; delete n[email]; return n })
  }

  async function savePassword(email: string) {
    const newPassword = editing[email]?.trim()
    if (!newPassword || newPassword.length < 6) {
      setError(er => ({ ...er, [email]: 'Min 6 characters' }))
      return
    }
    setSaving(email)
    try {
      const res = await fetch('/api/admin/update-password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, newPassword }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(er => ({ ...er, [email]: data.error ?? 'Failed' }))
        show(data.error ?? 'Failed to update password', { tone: 'error' })
      } else {
        setPwOverrides(p => ({ ...p, [email]: newPassword }))
        cancelEdit(email)
        show('Password updated', { tone: 'success' })
      }
    } finally {
      setSaving(null)
    }
  }

  const roleMeta = (role: string) => ROLE_META[role] ?? ROLE_META.uploader

  return (
    <div className="space-y-2">
      {/* Desktop table */}
      <div className="hidden sm:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
        <table className="w-full text-sm" style={{ minWidth: '520px' }}>
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              {['Name', 'Email', 'Password', 'Role', ''].map(h => (
                <th key={h} className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <motion.tbody variants={stagger.container} initial="hidden" animate="visible">
            {users.map(u => {
              const rm = roleMeta(u.role)
              const isEditing = u.email in editing
              const isSaving  = saving === u.email
              return (
                <motion.tr key={u.email} variants={stagger.item} className="border-t" style={{ borderColor: 'var(--border)' }}>
                  <td className="px-3 py-2.5 font-semibold text-xs whitespace-nowrap" style={{ color: 'var(--text)' }}>{u.name}</td>
                  <td className="px-3 py-2.5 text-xs tabular-nums" style={{ color: 'var(--text2)' }}>{u.email}</td>
                  <td className="px-3 py-2.5 min-w-[160px]">
                    <PasswordCell
                      show={!!showPw[u.email]}
                      password={pwOverrides[u.email] ?? u.password}
                      editing={isEditing ? editing[u.email] : undefined}
                      error={error[u.email]}
                      onToggleShow={() => toggleShow(u.email)}
                      onChange={v => setEditing(e => ({ ...e, [u.email]: v }))}
                      onEnter={() => savePassword(u.email)}
                      onEsc={() => cancelEdit(u.email)}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone={rm.tone}>{rm.label}</Badge>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <ActionButtons
                      isEditing={isEditing}
                      isSaving={isSaving}
                      onEdit={() => startEdit(u.email)}
                      onSave={() => savePassword(u.email)}
                      onCancel={() => cancelEdit(u.email)}
                    />
                  </td>
                </motion.tr>
              )
            })}
          </motion.tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <motion.div className="sm:hidden space-y-2" variants={stagger.container} initial="hidden" animate="visible">
        {users.map(u => {
          const rm = roleMeta(u.role)
          const isEditing = u.email in editing
          const isSaving  = saving === u.email
          return (
            <motion.div key={u.email} variants={stagger.item} className="rounded-xl border p-3 space-y-2" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{u.name}</p>
                  <p className="text-xs truncate tabular-nums" style={{ color: 'var(--text3)' }}>{u.email}</p>
                </div>
                <Badge tone={rm.tone}>{rm.label}</Badge>
              </div>
              <div className="space-y-1">
                <PasswordCell
                  show={!!showPw[u.email]}
                  password={pwOverrides[u.email] ?? u.password}
                  editing={isEditing ? editing[u.email] : undefined}
                  error={error[u.email]}
                  onToggleShow={() => toggleShow(u.email)}
                  onChange={v => setEditing(e => ({ ...e, [u.email]: v }))}
                  onEnter={() => savePassword(u.email)}
                  onEsc={() => cancelEdit(u.email)}
                />
                <div className="flex justify-end">
                  <ActionButtons
                    isEditing={isEditing}
                    isSaving={isSaving}
                    onEdit={() => startEdit(u.email)}
                    onSave={() => savePassword(u.email)}
                    onCancel={() => cancelEdit(u.email)}
                  />
                </div>
              </div>
            </motion.div>
          )
        })}
      </motion.div>
    </div>
  )
}

function PasswordCell({
  show, password, editing, error,
  onToggleShow, onChange, onEnter, onEsc,
}: {
  show: boolean
  password: string
  editing?: string
  error?: string
  onToggleShow: () => void
  onChange: (v: string) => void
  onEnter: () => void
  onEsc: () => void
}) {
  if (editing !== undefined) {
    return (
      <div className="space-y-1">
        <Input
          type="text"
          value={editing}
          onChange={e => onChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onEnter(); if (e.key === 'Escape') onEsc() }}
          invalid={!!error}
          className="text-xs font-mono"
          style={{ paddingTop: 4, paddingBottom: 4 }}
          autoFocus
        />
        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="text-[11px]"
              style={{ color: 'var(--error-text)' }}
              role="alert"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-1.5">
      <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text2)' }}>
        {show ? password : '•'.repeat(Math.min(password.length, 12))}
      </span>
      <button
        onClick={onToggleShow}
        aria-label={show ? 'Hide password' : 'Reveal password'}
        className="opacity-50 hover:opacity-100 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 rounded"
        style={{ outline: 'none', color: 'var(--text2)', lineHeight: 0 }}
      >
        <EyeIcon open={show} />
      </button>
    </div>
  )
}

function ActionButtons({
  isEditing, isSaving, onEdit, onSave, onCancel,
}: {
  isEditing: boolean
  isSaving: boolean
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
}) {
  if (isEditing) {
    return (
      <div className="flex gap-1">
        <Button
          size="sm"
          variant="primary"
          loading={isSaving}
          onClick={onSave}
        >
          Save
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={onCancel}
          disabled={isSaving}
        >
          Cancel
        </Button>
      </div>
    )
  }
  return (
    <Button size="sm" variant="secondary" onClick={onEdit}>
      Change
    </Button>
  )
}
