'use client'

import { useState } from 'react'
import { useWizard } from '@/context/wizard'
import type { ValidationResult } from '@/context/wizard'
import Card from '@/components/ui/Card'

export default function StepValidate() {
  const { state, dispatch } = useWizard()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function runValidation() {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/shopify/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: state.rows }),
      })
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? `HTTP ${res.status}`) }
      const { results }: { results: ValidationResult[] } = await res.json()
      dispatch({ type: 'SET_VALIDATION', results })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setLoading(false) }
  }

  const val = state.validation
  const okCount  = val?.filter(r => r.issues.length === 0).length ?? 0
  const errCount = val ? val.length - okCount : 0

  return (
    <Card icon="🔍" title="Step 2 · Validate" subtitle="Read-only checks against your live Shopify store — no writes">

      <button
        onClick={runValidation}
        disabled={loading}
        className="btn-base inline-flex items-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold mb-5"
        style={{ background: 'var(--accent)', boxShadow: loading ? 'none' : '0 2px 12px rgba(99,102,241,0.35)' }}
      >
        {loading ? (
          <>
            <svg className="spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
              <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
            </svg>
            Validating…
          </>
        ) : (
          <>{val ? 'Re-run checks' : 'Run pre-flight checks'}</>
        )}
      </button>

      {loading && (
        <div className="w-full h-1.5 rounded-full overflow-hidden mb-5" style={{ background: 'var(--surface2)' }}>
          <div className="progress-shimmer h-full rounded-full" style={{ width: '70%' }} />
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-start gap-2.5 text-sm text-red-400 bg-red-900/15 border border-red-900/30 rounded-xl px-4 py-3">
          <span className="mt-0.5 flex-shrink-0">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {val && (
        <>
          {errCount === 0 && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl border mb-5 text-sm animate-in"
              style={{ background: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.28)', color: '#059669' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 flex-shrink-0">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
              All {val.length} product{val.length !== 1 ? 's' : ''} passed — ready for Step 3.
            </div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            {[
              { label: 'Valid',  value: okCount,    color: '#10b981', bg: 'rgba(16,185,129,0.1)', border: 'rgba(16,185,129,0.2)' },
              { label: 'Issues', value: errCount,   color: '#f87171', bg: 'rgba(248,113,113,0.1)', border: 'rgba(248,113,113,0.2)' },
              { label: 'Total',  value: val.length, color: 'var(--text)', bg: 'var(--surface2)', border: 'var(--border)' },
            ].map(({ label, value, color, bg, border }) => (
              <div key={label} className="rounded-xl p-3 text-center border"
                style={{ background: bg, borderColor: border }}>
                <div className="text-2xl font-bold" style={{ color }}>{value}</div>
                <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--text3)' }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Mobile card list */}
          <div className="space-y-2 md:hidden">
            {val.map(r => (
              <div key={r.row} className="rounded-xl border px-4 py-3 transition-all"
                style={{
                  borderColor: r.issues.length ? 'rgba(248,113,113,0.3)' : 'rgba(16,185,129,0.3)',
                  background:  r.issues.length ? 'rgba(248,113,113,0.06)' : 'rgba(16,185,129,0.06)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>{r.product}</p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text3)' }}>Row {r.row}</p>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0 border ${r.issues.length ? 'text-red-600' : 'text-emerald-600'}`}
                    style={r.issues.length
                      ? { background: 'rgba(220,38,38,0.12)', borderColor: 'rgba(220,38,38,0.25)' }
                      : { background: 'rgba(5,150,105,0.12)', borderColor: 'rgba(5,150,105,0.25)' }}>
                    {r.issues.length ? `${r.issues.length} issue${r.issues.length > 1 ? 's' : ''}` : '✓ OK'}
                  </span>
                </div>
                {r.issues.map((issue, i) => (
                  <p key={i} className="text-xs text-red-400 mt-1.5 flex items-start gap-1">
                    <span className="flex-shrink-0">·</span> {issue}
                  </p>
                ))}
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {['Row', 'Product', 'Status', 'Issues'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-xs uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {val.map(r => (
                  <tr key={r.row} className="tr-hover border-t"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text3)' }}>{r.row}</td>
                    <td className="px-4 py-3 font-medium" style={{ color: 'var(--text)' }}>{r.product}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${r.issues.length ? 'text-red-600' : 'text-emerald-600'}`}
                    style={r.issues.length
                      ? { background: 'rgba(220,38,38,0.12)', borderColor: 'rgba(220,38,38,0.25)' }
                      : { background: 'rgba(5,150,105,0.12)', borderColor: 'rgba(5,150,105,0.25)' }}>
                        {r.issues.length ? '⚠ Issues' : '✓ OK'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>
                      {r.issues.join(' · ') || <span style={{ color: 'var(--text3)' }}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}
