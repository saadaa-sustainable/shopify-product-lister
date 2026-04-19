'use client'

import { useEffect, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import Card from '@/components/ui/Card'

function StatusBadge({ status }: { status: UploadOutcome['status'] }) {
  const config: Record<UploadOutcome['status'], { label: string; color: string; bg: string; border: string }> = {
    success: { label: 'Success', color: '#059669', bg: 'rgba(5,150,105,0.12)',   border: 'rgba(5,150,105,0.28)'  },
    partial:  { label: 'Partial', color: '#b45309', bg: 'rgba(217,119,6,0.12)',  border: 'rgba(217,119,6,0.28)'  },
    error:    { label: 'Failed',  color: '#dc2626', bg: 'rgba(220,38,38,0.12)',  border: 'rgba(220,38,38,0.28)'  },
    skipped:  { label: 'Skipped', color: 'var(--text3)', bg: 'var(--surface2)', border: 'var(--border2)'         },
  }
  const { label, color, bg, border } = config[status]
  return (
    <span
      className="text-xs font-semibold px-2.5 py-1 rounded-full border whitespace-nowrap"
      style={{ color, background: bg, borderColor: border }}
    >
      {label}
    </span>
  )
}

const SHOPIFY_STORE = process.env.NEXT_PUBLIC_SHOPIFY_STORE ?? ''

function adminLink(shopifyId?: string) {
  if (!shopifyId || !SHOPIFY_STORE) return null
  return `https://${SHOPIFY_STORE}/admin/products/${shopifyId}`
}

export default function StepResults() {
  const { state, dispatch } = useWizard()
  const outcomes = state.uploadResults ?? []
  const cardRef = useRef<HTMLDivElement>(null)
  const notifiedRef = useRef(false)

  useEffect(() => {
    if (outcomes.length > 0) {
      setTimeout(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100)
    }
  }, [outcomes.length])

  useEffect(() => {
    if (outcomes.length === 0 || notifiedRef.current) return
    notifiedRef.current = true
    const success = outcomes.filter(o => o.status === 'success').length
    const partial  = outcomes.filter(o => o.status === 'partial').length
    const error    = outcomes.filter(o => o.status === 'error').length
    fetch('/api/notify/upload-complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        total: outcomes.length,
        success,
        partial,
        error,
        products: outcomes.map(o => ({
          title: o.productName,
          handle: o.handle ?? '',
          status: o.status,
          shopifyId: o.shopifyId,
        })),
      }),
    }).catch(() => { /* non-blocking */ })
  }, [outcomes])

  const s = outcomes.filter(o => o.status === 'success').length
  const p = outcomes.filter(o => o.status === 'partial').length
  const e = outcomes.filter(o => o.status === 'error').length
  const sheetLog = state.sheetLogStatus

  const resultHeaders = ['Row', 'Product', 'Status', 'Shopify ID', 'Handle', 'Category', 'Metafields', 'Channels', 'Error']
  function resultRows() {
    return outcomes.map(o => [
      o.rowIndex, o.productName, o.status, o.shopifyId ?? '', o.handle ?? '',
      o.categorySet ?? '',
      `${o.metafields.filter(m => m.status === 'ok').length}/${o.metafields.length}`,
      o.channelsPublished,
      o.productError ?? o.channelsErrors.join('; ') ?? '',
    ])
  }

  function downloadCsv() {
    const csv = [resultHeaders, ...resultRows()].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'upload_results.csv'
    a.click()
  }

  async function downloadExcel() {
    const { utils, writeFile } = await import('xlsx')
    const ws = utils.aoa_to_sheet([resultHeaders, ...resultRows()])
    const wb = utils.book_new()
    utils.book_append_sheet(wb, ws, 'Results')
    writeFile(wb, 'upload_results.xlsx')
  }

  return (
    <div ref={cardRef}>
    <Card
      icon={
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
          <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
        </svg>
      }
      title="Step 4 · Results"
      subtitle="Per-product upload outcomes"
    >

      {/* Stats grid */}
      <div className="grid grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Created', value: s, color: '#10b981', bg: 'rgba(16,185,129,0.1)',  border: 'rgba(16,185,129,0.2)' },
          { label: 'Partial', value: p, color: '#fbbf24', bg: 'rgba(251,191,36,0.1)',  border: 'rgba(251,191,36,0.2)' },
          { label: 'Failed',  value: e, color: '#f87171', bg: 'rgba(248,113,113,0.1)', border: 'rgba(248,113,113,0.2)' },
          { label: 'Total',   value: outcomes.length, color: 'var(--text)', bg: 'var(--surface2)', border: 'var(--border)' },
        ].map(({ label, value, color, bg, border }) => (
          <div key={label} className="rounded-xl p-3 text-center border"
            style={{ background: bg, borderColor: border }}>
            <div className="text-2xl font-bold" style={{ color }}>{value}</div>
            <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--text3)' }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Google Sheets chip */}
      {sheetLog && (
        <div className={`mb-5 flex items-center gap-2 text-sm rounded-xl px-4 py-3 border ${
          sheetLog.kind === 'ok'    ? 'bg-emerald-900/10 border-emerald-900/30 text-emerald-400' :
          sheetLog.kind === 'error' ? 'bg-red-900/10 border-red-900/30 text-red-400' : ''
        }`}
          style={sheetLog.kind === 'skipped' ? { background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text3)' } : {}}
        >
          <span>📊</span>
          <span>Google Sheet: {sheetLog.msg}</span>
        </div>
      )}

      {/* Mobile: card list */}
      <div className="space-y-2 md:hidden">
        {outcomes.map(o => (
          <div key={o.rowIndex} className="rounded-xl px-4 py-3 border" style={{ background: 'var(--surface2)', borderColor: 'var(--border)' }}>
            <div className="flex items-start justify-between gap-2 mb-1.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{o.productName}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text3)' }}>
                  {o.handle ? `@${o.handle}` : `Row ${o.rowIndex}`}
                  {o.categorySet && ` · ${o.categorySet}`}
                </p>
              </div>
              <StatusBadge status={o.status} />
            </div>
            <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--text3)' }}>
              {o.metafields.length > 0 && (
                <span>Metafields: {o.metafields.filter(m => m.status === 'ok').length}/{o.metafields.length}</span>
              )}
              <span>Channels: {o.channelsPublished}</span>
            </div>
            {adminLink(o.shopifyId) && (
              <a href={adminLink(o.shopifyId)!} target="_blank" rel="noopener noreferrer"
                className="inline-block text-xs font-medium mt-2 transition hover:opacity-70"
                style={{ color: 'var(--accent)' }}>
                View in Shopify admin ↗
              </a>
            )}
            {o.productError && (
              <p className="text-xs text-red-400 mt-1.5 flex items-start gap-1">
                <span>·</span> {o.productError}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Desktop: table */}
      <div className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
        <table className="w-full text-sm">
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              {['Row', 'Product', 'Status', 'ID', 'Handle', 'Category', 'Metafields', 'Channels', ''].map(h => (
                <th key={h} className="px-4 py-3 text-left font-semibold text-xs uppercase tracking-wide whitespace-nowrap"
                  style={{ color: 'var(--text3)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {outcomes.map(o => {
              const mfOk = o.metafields.filter(m => m.status === 'ok').length
              return (
                <tr key={o.rowIndex} className="border-t" style={{ borderColor: 'var(--border)' }}>
                  <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text3)' }}>{o.rowIndex}</td>
                  <td className="px-4 py-3 font-semibold max-w-[200px] truncate" style={{ color: 'var(--text)' }}>{o.productName}</td>
                  <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                  <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text3)' }}>{o.shopifyId ?? '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{o.handle ?? '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{o.categorySet ?? '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{o.metafields.length ? `${mfOk}/${o.metafields.length}` : '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{o.channelsPublished}</td>
                  <td className="px-4 py-3">
                    {adminLink(o.shopifyId) && (
                      <a href={adminLink(o.shopifyId)!} target="_blank" rel="noopener noreferrer"
                        className="text-xs font-medium whitespace-nowrap transition hover:opacity-70"
                        style={{ color: 'var(--accent)' }}>
                        View ↗
                      </a>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-3 mt-5">
        <button
          onClick={downloadCsv}
          className="flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-semibold border transition active:scale-95"
          style={{ borderColor: '#059669', color: '#059669', background: 'transparent' }}
        >
          📥 CSV
        </button>
        <button
          onClick={downloadExcel}
          className="flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition active:scale-95"
          style={{ background: '#059669', boxShadow: '0 2px 10px rgba(5,150,105,0.35)' }}
        >
          📊 Excel
        </button>
        {e > 0 && (
          <button
            onClick={() => dispatch({ type: 'RETRY_FAILED' })}
            className="flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition active:scale-95"
            style={{ background: '#dc2626', boxShadow: '0 2px 10px rgba(220,38,38,0.35)' }}
          >
            Retry {e} failed row{e !== 1 ? 's' : ''}
          </button>
        )}
        <button
          onClick={() => dispatch({ type: 'RESET' })}
          className="flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5 rounded-xl border text-sm font-medium transition hover:opacity-80"
          style={{ borderColor: 'var(--border2)', color: 'var(--text2)', background: 'var(--surface2)' }}
        >
          ↩ Upload another file
        </button>
      </div>
    </Card>
    </div>
  )
}
