'use client'

import { useState } from 'react'
import { m, stagger, listItem } from '@/lib/motion'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { IconCheck, IconLoader } from '@/components/ui/icons'

interface UserRecord {
  email: string
  name: string
  role: string
  password: string
}

const ROLE_LABELS: Record<string, { label: string; fg: string; bg: string }> = {
  admin:    { label: 'Admin',    fg: 'var(--accent-text)',  bg: 'var(--accent-soft)' },
  uploader: { label: 'Uploader', fg: 'var(--info-text)',    bg: 'var(--info-bg)'     },
  graphic:  { label: 'Graphic',  fg: 'var(--warning-text)', bg: 'var(--warning-bg)'  },
}

export default function AdminCredentials({ users }: { users: UserRecord[] }) {
  const [showPw, setShowPw]       = useState<Record<string, boolean>>({})
  const [editing, setEditing]     = useState<Record<string, string>>({})
  const [saving, setSaving]       = useState<string | null>(null)
  const [saved, setSaved]         = useState<string | null>(null)
  const [error, setError]         = useState<Record<string, string>>({})
  /** Email whose password change is awaiting explicit confirmation. */
  const [confirming, setConfirming] = useState<string | null>(null)
  // Track saved passwords locally so the reveal toggle reflects the new value immediately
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

  /** Validation identical to savePassword's guard; on pass, opens the confirm gate. */
  function requestSave(email: string) {
    const newPassword = editing[email]?.trim()
    if (!newPassword || newPassword.length < 6) {
      setError(er => ({ ...er, [email]: 'Min 6 characters' }))
      return
    }
    setConfirming(email)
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

  const confirmingUser = confirming ? users.find(u => u.email === confirming) : undefined
  const pendingPwLength = confirming ? (editing[confirming]?.trim().length ?? 0) : 0

  return (
    <div className="space-y-2">
      {/* Desktop table */}
      <div className="hidden sm:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
        <table className="w-full text-sm" style={{ minWidth: '520px' }}>
          <thead>
            <tr style={{ background: 'var(--bg-muted)' }}>
              {['Name', 'Email', 'Password', 'Role', ''].map((h, i) => (
                <th key={i} className="microlabel px-3 py-2.5 text-left">{h}</th>
              ))}
            </tr>
          </thead>
          <m.tbody variants={stagger(0.04)} initial="hidden" animate="visible">
            {users.map(u => {
              const rl = r(u.role)
              const isEditing = u.email in editing
              const isSaving  = saving === u.email
              return (
                <m.tr key={u.email} variants={listItem} className="border-t" style={{ borderColor: 'var(--border-soft)' }}>
                  <td className="px-3 py-2.5 font-semibold text-xs whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{u.name}</td>
                  <td className="mono-num px-3 py-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>{u.email}</td>
                  <td className="px-3 py-2.5 min-w-[160px]">
                    <PasswordCell
                      show={!!showPw[u.email]}
                      password={pwOverrides[u.email] ?? u.password}
                      editing={isEditing ? editing[u.email] : undefined}
                      error={error[u.email]}
                      saved={saved === u.email}
                      onToggleShow={() => toggleShow(u.email)}
                      onChange={v => setEditing(e => ({ ...e, [u.email]: v }))}
                      onEnter={() => requestSave(u.email)}
                      onEsc={() => cancelEdit(u.email)}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="tag" style={{ color: rl.fg, background: rl.bg, borderColor: 'transparent' }}>{rl.label}</span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <ActionButtons
                      isEditing={isEditing}
                      isSaving={isSaving}
                      saved={saved === u.email}
                      onEdit={() => startEdit(u.email)}
                      onSave={() => requestSave(u.email)}
                      onCancel={() => cancelEdit(u.email)}
                    />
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
          const rl = r(u.role)
          const isEditing = u.email in editing
          const isSaving  = saving === u.email
          return (
            <m.div key={u.email} variants={listItem} className="rounded-xl border p-3 space-y-2" style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate" style={{ color: 'var(--text-primary)' }}>{u.name}</p>
                  <p className="mono-num text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{u.email}</p>
                </div>
                <span className="tag flex-shrink-0" style={{ color: rl.fg, background: rl.bg, borderColor: 'transparent' }}>{rl.label}</span>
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
                  onEnter={() => requestSave(u.email)}
                  onEsc={() => cancelEdit(u.email)}
                />
                <div className="flex justify-end">
                  <ActionButtons
                    isEditing={isEditing}
                    isSaving={isSaving}
                    saved={saved === u.email}
                    onEdit={() => startEdit(u.email)}
                    onSave={() => requestSave(u.email)}
                    onCancel={() => cancelEdit(u.email)}
                  />
                </div>
              </div>
            </m.div>
          )
        })}
      </m.div>

      {/* Confirm gate — password change writes to the team credential sheet */}
      <ConfirmDialog
        open={confirming !== null}
        title={`Change password for ${confirmingUser?.name ?? confirming ?? ''}?`}
        message="Updates this login credential in the team sheet. The new password applies from the next sign-in."
        details={confirming ? [
          confirming,
          `Role: ${r(confirmingUser?.role ?? 'uploader').label}`,
          `New password: ${pendingPwLength} characters`,
        ] : []}
        confirmLabel="Update password"
        loading={confirming !== null && saving === confirming}
        onConfirm={() => {
          const email = confirming
          if (!email) return
          savePassword(email).finally(() => setConfirming(null))
        }}
        onCancel={() => setConfirming(null)}
      />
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
          className="input mono-num w-full text-xs"
          style={{ minHeight: '34px', padding: '6px 10px' }}
          autoFocus
        />
        {error && <span className="tag tag-error">{error}</span>}
      </div>
    )
  }
  if (saved) {
    return (
      <span className="tag tag-success">
        <IconCheck size={11} /> Password updated
      </span>
    )
  }
  return (
    <div className="flex items-center gap-2">
      <span className="mono-num text-xs" style={{ color: 'var(--text-secondary)' }}>
        {show ? password : '•'.repeat(Math.min(password.length, 12))}
      </span>
      <button
        onClick={onToggleShow}
        className="microlabel opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
        tabIndex={-1}
      >
        {show ? 'Hide' : 'Show'}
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
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition hover:opacity-80 disabled:opacity-50"
          style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
        >
          {isSaving && <span className="spin inline-flex"><IconLoader size={11} /></span>}
          Save
        </button>
        <button
          onClick={onCancel}
          className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-70"
          style={{ borderColor: 'var(--border-mid)', color: 'var(--text-tertiary)' }}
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
      style={{ borderColor: 'var(--border-mid)', color: 'var(--text-tertiary)' }}
    >
      Change
    </button>
  )
}
