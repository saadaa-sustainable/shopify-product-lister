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
  const [showPw, setShowPw] = useState<Record<string, boolean>>({})
  const [editing, setEditing]   = useState<Record<string, string>>({})
  const [saving, setSaving]     = useState<string | null>(null)
  const [modal, setModal]       = useState<string | null>(null) // updated USERS JSON
  const [copyDone, setCopyDone] = useState(false)
  const [error, setError]       = useState<Record<string, string>>({})

  function toggleShow(email: string) {
    setShowPw(s => ({ ...s, [email]: !s[email] }))
  }

  function startEdit(email: string, current: string) {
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
      setError(er => ({ ...er, [email]: 'Password must be at least 6 characters' }))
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
        setModal(data.usersJson)
        cancelEdit(email)
      }
    } finally {
      setSaving(null)
    }
  }

  async function copyJson() {
    if (!modal) return
    await navigator.clipboard.writeText(modal)
    setCopyDone(true)
    setTimeout(() => setCopyDone(false), 2000)
  }

  return (
    <>
      {/* Updated USERS JSON modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => setModal(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border p-6 space-y-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
            onClick={e => e.stopPropagation()}
          >
            <div>
              <h3 className="font-bold text-sm" style={{ color: 'var(--text)' }}>Password updated — apply to Vercel</h3>
              <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>
                Copy this JSON and update the <code className="font-mono">USERS</code> environment variable in your Vercel dashboard, then redeploy.
              </p>
            </div>
            <pre
              className="rounded-xl p-3 text-xs overflow-x-auto"
              style={{ background: 'var(--surface2)', color: 'var(--text2)', maxHeight: '160px' }}
            >
              {modal}
            </pre>
            <div className="flex gap-2">
              <button
                onClick={copyJson}
                className="flex-1 py-2 rounded-xl text-sm font-semibold transition"
                style={{ background: 'var(--accent)', color: '#fff', opacity: copyDone ? 0.7 : 1 }}
              >
                {copyDone ? '✓ Copied!' : 'Copy JSON'}
              </button>
              <button
                onClick={() => setModal(null)}
                className="px-4 py-2 rounded-xl text-sm font-semibold border transition hover:opacity-70"
                style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
        <table className="w-full text-sm">
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              {['Name', 'Email', 'Password', 'Role', ''].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map(u => {
              const r = ROLE_LABELS[u.role] ?? ROLE_LABELS.uploader
              const isEditing = u.email in editing
              const isSaving  = saving === u.email
              return (
                <tr key={u.email} className="border-t" style={{ borderColor: 'var(--border)' }}>
                  <td className="px-4 py-3 font-semibold" style={{ color: 'var(--text)' }}>{u.name}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{u.email}</td>
                  <td className="px-4 py-3">
                    {isEditing ? (
                      <div className="space-y-1">
                        <input
                          type="text"
                          value={editing[u.email]}
                          onChange={e => setEditing(ed => ({ ...ed, [u.email]: e.target.value }))}
                          onKeyDown={e => { if (e.key === 'Enter') savePassword(u.email); if (e.key === 'Escape') cancelEdit(u.email) }}
                          className="w-full px-2 py-1 rounded-lg border text-xs font-mono"
                          style={{ background: 'var(--surface2)', borderColor: 'var(--accent)', color: 'var(--text)' }}
                          autoFocus
                        />
                        {error[u.email] && <p className="text-xs" style={{ color: '#dc2626' }}>{error[u.email]}</p>}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs" style={{ color: 'var(--text2)' }}>
                          {showPw[u.email] ? u.password : '•'.repeat(Math.min(u.password.length, 10))}
                        </span>
                        <button
                          onClick={() => toggleShow(u.email)}
                          className="text-xs opacity-50 hover:opacity-100 transition-opacity"
                          title={showPw[u.email] ? 'Hide' : 'Show'}
                        >
                          {showPw[u.email] ? '🙈' : '👁'}
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ color: r.color, background: r.bg }}>
                      {r.label}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {isEditing ? (
                      <div className="flex gap-1">
                        <button
                          onClick={() => savePassword(u.email)}
                          disabled={isSaving}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold transition hover:opacity-80 disabled:opacity-50"
                          style={{ background: 'var(--accent)', color: '#fff' }}
                        >
                          {isSaving ? '…' : 'Save'}
                        </button>
                        <button
                          onClick={() => cancelEdit(u.email)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-70"
                          style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => startEdit(u.email, u.password)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold border transition hover:opacity-70"
                        style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}
                      >
                        Change
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
