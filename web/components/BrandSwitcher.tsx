'use client'
import { useState } from 'react'
import { useBrand } from '@/context/brand'

export default function BrandSwitcher({ allowed }: { allowed: { id: string; label: string }[] }) {
  const current = useBrand()
  const [busy, setBusy] = useState(false)
  if (allowed.length <= 1) return null

  async function switchTo(id: string) {
    if (id === current.id || busy) return
    setBusy(true)
    await fetch('/api/brand', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brandId: id }),
    })
    window.location.reload()
  }

  return (
    <select
      aria-label="Active brand"
      value={current.id}
      disabled={busy}
      onChange={e => switchTo(e.target.value)}
      className="text-xs font-semibold rounded-lg px-2 py-1.5 border cursor-pointer"
      style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)', borderColor: 'var(--border-primary)' }}
    >
      {allowed.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
    </select>
  )
}
