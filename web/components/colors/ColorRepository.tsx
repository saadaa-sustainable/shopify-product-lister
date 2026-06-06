'use client'

import { useState, useEffect, useMemo } from 'react'
import type { ColorSwatch } from '@/lib/shopify-client'

const ADMIN_STORE = 'saadaa-design'
const numericId = (gid: string) => gid.split('/').pop() ?? gid

function CopyIcon({ done }: { done: boolean }) {
  return done ? (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
  )
}

export default function ColorRepository() {
  const [colors, setColors] = useState<ColorSwatch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [active, setActive] = useState<ColorSwatch | null>(null)

  useEffect(() => {
    let on = true
    ;(async () => {
      try {
        const res = await fetch('/api/shopify/colors')
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Load failed')
        if (on) setColors(data.colors ?? [])
      } catch (e) {
        if (on) setError(e instanceof Error ? e.message : 'Load failed')
      } finally {
        if (on) setLoading(false)
      }
    })()
    return () => { on = false }
  }, [])

  // Esc closes the overlay
  useEffect(() => {
    if (!active) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setActive(null) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [active])

  async function copy(text: string, key: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setToast(`Copied ${label}`)
      setTimeout(() => setCopied(c => (c === key ? null : c)), 1200)
      setTimeout(() => setToast(t => (t === `Copied ${label}` ? null : t)), 1600)
    } catch {
      setToast('Copy failed')
      setTimeout(() => setToast(null), 1600)
    }
  }

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return colors
    return colors.filter(c => c.name.toLowerCase().includes(s) || (c.hex ?? '').toLowerCase().includes(s) || c.rgb.toLowerCase().includes(s))
  }, [colors, q])

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-lg sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>Color repository</h1>
        <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text3)' }}>
          {loading ? 'Loading swatches…' : `${colors.length} colors · tap a name or hex to copy, tap a swatch to see its products`}
        </p>
      </div>

      {/* Search */}
      <div className="relative">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text3)' }}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search by name or hex…"
          className="w-full pl-9 pr-3 py-2.5 rounded-xl border text-base focus:outline-none focus:ring-2"
          style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', color: 'var(--text)', ['--tw-ring-color' as string]: 'var(--accent-soft)' }}
        />
      </div>

      {error && <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</div>}

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="rounded-2xl border animate-pulse" style={{ background: 'var(--surface)', borderColor: 'var(--border)', height: 130 }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border py-16 text-center text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text3)' }}>No colors found.</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
          {filtered.map(c => {
            const hex = c.hex ?? c.rgb
            return (
              <div key={c.name} className="rounded-2xl border overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                {/* Swatch — tap to open products */}
                <button
                  type="button"
                  onClick={() => setActive(c)}
                  className="relative w-full h-16 sm:h-28 group"
                  style={{ background: c.rgb }}
                  aria-label={`${c.name} — view ${c.products.length} products`}
                >
                  <span className="absolute inset-x-0 bottom-0 flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-white" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.45), transparent)' }}>
                    {c.products.length} product{c.products.length === 1 ? '' : 's'}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="opacity-90"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                  </span>
                </button>

                {/* Copy rows */}
                <div className="p-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => copy(c.name, `${c.name}:n`, 'name')}
                    className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors active:scale-[0.98]"
                    style={{ color: 'var(--text)', background: copied === `${c.name}:n` ? 'var(--accent-soft)' : 'transparent' }}
                  >
                    <span className="truncate text-left">{c.name}</span>
                    <span className="shrink-0" style={{ color: copied === `${c.name}:n` ? '#16a34a' : 'var(--text3)' }}><CopyIcon done={copied === `${c.name}:n`} /></span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copy(hex, `${c.name}:h`, hex)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-[11px] sm:text-xs font-mono transition-colors active:scale-[0.98]"
                    style={{ color: 'var(--text2)', background: copied === `${c.name}:h` ? 'var(--accent-soft)' : 'var(--bg-muted)' }}
                  >
                    <span className="truncate text-left">{hex}</span>
                    <span className="shrink-0" style={{ color: copied === `${c.name}:h` ? '#16a34a' : 'var(--text3)' }}><CopyIcon done={copied === `${c.name}:h`} /></span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg" style={{ background: 'var(--text)', color: 'var(--bg-base)' }} role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {/* Products overlay */}
      {active && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setActive(null)}>
          <div
            className="w-full sm:max-w-2xl bg-[--surface] rounded-t-2xl sm:rounded-2xl border max-h-[88vh] flex flex-col"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-xl)' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Overlay header */}
            <div className="flex items-center gap-3 p-4 border-b" style={{ borderColor: 'var(--border)' }}>
              <span className="w-12 h-12 rounded-xl border shrink-0" style={{ background: active.rgb, borderColor: 'var(--border)' }} />
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-base truncate" style={{ color: 'var(--text)' }}>{active.name}</h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <button type="button" onClick={() => copy(active.hex ?? active.rgb, `m:h`, active.hex ?? active.rgb)} className="text-xs font-mono inline-flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>
                    {active.hex ?? active.rgb} <CopyIcon done={copied === 'm:h'} />
                  </button>
                  <button type="button" onClick={() => copy(active.rgb, `m:r`, active.rgb)} className="text-xs font-mono inline-flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>
                    {active.rgb} <CopyIcon done={copied === 'm:r'} />
                  </button>
                </div>
              </div>
              <button onClick={() => setActive(null)} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            {/* Products */}
            <div className="p-4 overflow-y-auto">
              <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: 'var(--text2)' }}>Used in {active.products.length} product{active.products.length === 1 ? '' : 's'}</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {active.products.map(p => (
                  <a
                    key={p.id}
                    href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(p.id)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="group block rounded-xl border overflow-hidden transition-transform hover:-translate-y-0.5"
                    style={{ background: 'var(--bg-white)', borderColor: 'var(--border)' }}
                  >
                    <div className="aspect-[3/4]" style={{ background: 'var(--bg-muted)' }}>
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image} alt={p.title} className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px]" style={{ color: 'var(--text3)' }}>no image</div>
                      )}
                    </div>
                    <p className="text-[11px] leading-tight p-2 line-clamp-2" style={{ color: 'var(--text2)' }}>{p.title}</p>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
