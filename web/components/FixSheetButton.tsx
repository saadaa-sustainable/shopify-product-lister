'use client'

import { useState } from 'react'

export default function FixSheetButton() {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const [msg, setMsg] = useState('')

  async function run() {
    setStatus('loading')
    setMsg('')
    try {
      const res = await fetch('/api/admin/fix-sheet', { method: 'POST' })
      const data = await res.json()
      if (res.ok) { setStatus('ok'); setMsg(data.message ?? 'Done') }
      else { setStatus('error'); setMsg(data.error ?? 'Failed') }
    } catch {
      setStatus('error'); setMsg('Network error')
    }
  }

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
      <button
        onClick={run}
        disabled={status === 'loading'}
        className="px-4 py-2.5 rounded-xl text-sm font-semibold border transition active:scale-95 disabled:opacity-50"
        style={{ borderColor: 'rgba(99,102,241,0.35)', color: 'var(--accent)', background: 'var(--accent-soft)' }}
      >
        {status === 'loading' ? '⏳ Fixing…' : '🔧 Fix Sheet Structure'}
      </button>
      {status === 'ok'    && <p className="text-xs font-medium" style={{ color: '#059669' }}>✓ {msg}</p>}
      {status === 'error' && <p className="text-xs font-medium" style={{ color: '#dc2626' }}>✗ {msg}</p>}
    </div>
  )
}
