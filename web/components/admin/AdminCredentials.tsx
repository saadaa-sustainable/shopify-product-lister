'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Eye, EyeOff, Pencil, Check, X } from 'lucide-react'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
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

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2'

const iconBtn =
  `flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`

const iconBtnQuiet =
  `${iconBtn} text-[var(--text-tertiary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]`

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
    <motion.ul
      variants={stagger.container}
      initial="hidden"
      animate="visible"
      className="overflow-hidden rounded-xl border border-[var(--border-primary)]"
      aria-label="Team credentials"
    >
      {users.map(u => {
        const rm = roleMeta(u.role)
        const isEditing = u.email in editing
        const isSaving  = saving === u.email
        const revealed  = !!showPw[u.email]
        return (
          <motion.li
            key={u.email}
            variants={stagger.item}
            className="border-b border-[var(--border-soft)] px-3 py-2 last:border-b-0 sm:px-4"
          >
            <div className="flex min-h-[52px] flex-wrap items-center gap-x-3 gap-y-2">
              {/* Identity */}
              <div className="min-w-0 flex-1 basis-44">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{u.name}</p>
                  <Badge tone={rm.tone}>{rm.label}</Badge>
                </div>
                <p className="truncate text-xs text-[var(--text-tertiary)]">{u.email}</p>
              </div>

              {/* Password cluster — right-aligned on all breakpoints */}
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
                {isEditing ? (
                  <>
                    <label className="sr-only" htmlFor={`pw-${u.email}`}>New password for {u.name}</label>
                    <Input
                      id={`pw-${u.email}`}
                      type="text"
                      value={editing[u.email]}
                      onChange={e => setEditing(ed => ({ ...ed, [u.email]: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') savePassword(u.email); if (e.key === 'Escape') cancelEdit(u.email) }}
                      invalid={!!error[u.email]}
                      className="w-36 font-mono text-xs sm:w-44"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => savePassword(u.email)}
                      disabled={isSaving}
                      aria-label={`Save password for ${u.name}`}
                      className={`${iconBtn} bg-[var(--brand-primary)] text-[var(--primary-foreground)] hover:bg-[var(--brand-hover)]`}
                    >
                      {isSaving
                        ? <Spinner size={14} label={`Saving password for ${u.name}`} />
                        : <Check className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelEdit(u.email)}
                      disabled={isSaving}
                      aria-label={`Cancel password change for ${u.name}`}
                      className={iconBtnQuiet}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {revealed ? (pwOverrides[u.email] ?? u.password) : '••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleShow(u.email)}
                      aria-label={revealed ? `Hide password for ${u.name}` : `Reveal password for ${u.name}`}
                      className={iconBtnQuiet}
                    >
                      {revealed
                        ? <EyeOff className="h-4 w-4" aria-hidden="true" />
                        : <Eye className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(u.email)}
                      aria-label={`Change password for ${u.name}`}
                      className={iconBtnQuiet}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <AnimatePresence>
              {isEditing && error[u.email] && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mt-1 text-right text-xs text-[var(--error-text)]"
                  role="alert"
                >
                  {error[u.email]}
                </motion.p>
              )}
            </AnimatePresence>
          </motion.li>
        )
      })}
    </motion.ul>
  )
}
