'use client'

import { useState } from 'react'

interface UserRecord {
  email: string
  name: string
  role: string
  password: string
}

const ROLE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  admin:    { label: 'Admin',    color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
  uploader: { label: 'Uploader', color: '#0369a1', bg: 'rgba(3,105,161,0.12)'  },
  graphic:  { label: 'Graphic',  color: '#b45309', bg: 'rgba(180,83,9,0.12)'   },
}

export default function AdminCredentials({ users }: { users: UserRecord[] }) {
  const [showPw, setShowPw]       = useState<Record<string, boolean>>({})
  const [editing, setEditing]     = useState<Record<string, string>>({})
  const [saving, setSaving]       = useState<string | null>(null)
  const [saved, setSaved]         = useState<string | null>(null)
  const [error, setError]         = useState<Record<string, string>>({})
  // Track saved passwords locally so the eye icon reflects the new value immediately
  const [pwOverrides, setPwOverrides] = useState<Record<string, string>>({})

  function toggleShow(email: string) {
    setShowPw(s => ({ ...s, [email]: !s[email] }))
  }

  function startEdit(email: string) {
    const current = pwOverrides[email] ?? users.find(u => u.email === email)?.password ?? ''
    setEditing(e => ({ ...e, [email]: current }))
    setError(er => ({ ...er, [email]: '' }))
    setSaved(null)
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
      } else {
        setPwOverrides(p => ({ ...p, [email]: newPassword }))
        cancelEdit(email)
        setSaved(email)
        setTimeout(() => setSaved(s => s === email ? null : s), 3000)
      }
    } finally {
      setSaving(null)
    }
  }

  const r = (role: string) => ROLE_LABELS[role] ?? ROLE_LABELS.uploader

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
          <tbody>
            {users.map(u => {
              const rl = r(u.role)
              const isEditing = u.email in editing
              const isSaving  = saving === u.email
              return (
                <tr key={u.email} className="border-t" style={{ borderColor: 'var(--border)' }}>
                  <td className="px-3 py-2.5 font-semibold text-xs whitespace-nowrap" style={{ color: 'var(--text)' }}>{u.name}</td>
                  <td className="px-3 py-2.5 text-xs" style={{ color: 'var(--text2)' }}>{u.email}</td>
                  <td className="px-3 py-2.5 min-w-[160px]">
                    <PasswordCell
                      show={!!showPw[u.email]}
                      password={pwOverrides[u.email] ?? u.password}
                      editing={isEditing ? editing[u.email] : undefined}
                      error={error[u.email]}
                      saved={saved === u.email}
                      onToggleShow={() => toggleShow(u.email)}
                      onChange={v => setEditing(e => ({ ...e, [u.email]: v }))}
                      onEnter={() => savePassword(u.email)}
                      onEsc={() => cancelEdit(u.email)}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ color: rl.color, background: rl.bg }}>{rl.label}</span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <ActionButtons
                      isEditing={isEditing}
                      isSaving={isSaving}
                      saved={saved === u.email}
                      onEdit={() => startEdit(u.email)}
                      onSave={() => savePassword(u.email)}
                      onCancel={() => cancelEdit(u.email)}
                    />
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
          const rl = r(u.role)
          const isEditing = u.email in editing
          const isSaving  = saving === u.email
          return (
            <div key={u.email} className="rounded-xl border p-3 space-y-2" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{u.name}</p>
                  <p className="text-xs truncate" style={{ color: 'var(--text3)' }}>{u.email}</p>
                </div>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0" style={{ color: rl.color, background: rl.bg }}>{rl.label}</span>
              </div>
              <div className="space-y-1">
                <PasswordCell
                  show={!!showPw[u.email]}
                  password={u.password}
                  editing={isEditing ? editing[u.email] : undefined}
                  error={error[u.email]}
                  saved={saved === u.email}
                  onToggleShow={() => toggleShow(u.email)}
                  onChange={v => setEditing(e => ({ ...e, [u.email]: v }))}
                  onEnter={() => savePassword(u.email)}
                  onEsc={() => cancelEdit(u.email)}
                />
                <div className="flex justify-end">
                  <ActionButtons
                    isEditing={isEditing}
                    isSaving={isSaving}
                    saved={saved === u.email}
                    onEdit={() => startEdit(u.email)}
                    onSave={() => savePassword(u.email)}
                    onCancel={() => cancelEdit(u.email)}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function PasswordCell({
  show, password, editing, error, saved,
  onToggleShow, onChange, onEnter, onEsc,
}: {
  show: boolean
  password: string
  editing?: string
  error?: string
  saved?: boolean
  onToggleShow: () => void
  onChange: (v: string) => void
  onEnter: () => void
  onEsc: () => void
}) {
  if (editing !== undefined) {
    return (
      <div className="space-y-1">
        <input
          type="text"
          value={editing}
          onChange={e => onChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onEnter(); if (e.key === 'Escape') onEsc() }}
          className="w-full px-2 py-1 rounded-lg border text-xs font-mono"
          style={{ background: 'var(--surface2)', borderColor: 'var(--accent)', color: 'var(--text)', outline: 'none' }}
          autoFocus
        />
        {error && <p className="text-[10px]" style={{ color: '#dc2626' }}>{error}</p>}
      </div>
    )
  }
  if (saved) {
    return <p className="text-xs font-medium" style={{ color: '#059669' }}>✓ Password updated</p>
  }
  return (
    <div className="flex items-center gap-1.5">
      <span className="font-mono text-xs" style={{ color: 'var(--text2)' }}>
        {show ? password : '•'.repeat(Math.min(password.length, 12))}
      </span>
      <button onClick={onToggleShow} className="text-sm opacity-50 hover:opacity-100 transition-opacity" tabIndex={-1}>
        {show ? '🙈' : '👁'}
      </button>
    </div>
  )
}

function ActionButtons({
  isEditing, isSaving, saved, onEdit, onSave, onCancel,
}: {
  isEditing: boolean
  isSaving: boolean
  saved: boolean
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
}) {
  if (saved) return null
  if (isEditing) {
    return (
      <div className="flex gap-1">
        <button
          onClick={onSave}
          disabled={isSaving}
          className="px-2.5 py-1 rounded-lg text-xs font-semibold transition hover:opacity-80 disabled:opacity-50"
          style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
        >
          {isSaving ? '…' : 'Save'}
        </button>
        <button
          onClick={onCancel}
          className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-70"
          style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}
        >
          Cancel
        </button>
      </div>
    )
  }
  return (
    <button
      onClick={onEdit}
      className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-70"
      style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}
    >
      Change
    </button>
  )
}
