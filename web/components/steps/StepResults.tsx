'use client'

import { useEffect, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import { useBrand } from '@/context/brand'
import Card from '@/components/ui/Card'
import { motion } from 'framer-motion'

function StatusBadge({ status }: { status: UploadOutcome['status'] }) {
  const config: Record<UploadOutcome['status'], { label: string; color: string; bg: string; border: string }> = {
    success: { label: 'Success', color: 'var(--success-text)', bg: 'var(--success-bg)',   border: 'rgba(79, 175, 125, 0.3)'  },
    partial:  { label: 'Partial', color: 'var(--warning-text)', bg: 'var(--warning-bg)',  border: 'var(--warning-border)'  },
    error:    { label: 'Failed',  color: 'var(--error-text)', bg: 'var(--error-bg)',  border: 'rgba(192, 57, 43, 0.3)'  },
    skipped:  { label: 'Skipped', color: 'var(--text-tertiary)', bg: 'var(--bg-muted)', border: 'var(--border-mid)'         },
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

export default function StepResults() {
  const { state, dispatch } = useWizard()
  const brand = useBrand()

  function adminLink(shopifyId?: string) {
    if (!shopifyId || !brand.storeDomain) return null
    return `https://${brand.storeDomain}/admin/products/${shopifyId}`
  }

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
    <Card icon="📊" title="Step 4 · Results" subtitle="Per-product upload outcomes">

      {/* Stats grid */}
      <div className="grid grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Created', value: s, color: 'var(--success-text)', bg: 'var(--success-bg)',  border: 'rgba(79, 175, 125, 0.2)' },
          { label: 'Partial', value: p, color: 'var(--warning-text)', bg: 'var(--warning-bg)',  border: 'var(--warning-border)' },
          { label: 'Failed',  value: e, color: 'var(--error-text)', bg: 'var(--error-bg)', border: 'rgba(192, 57, 43, 0.2)' },
          { label: 'Total',   value: outcomes.length, color: 'var(--text-primary)', bg: 'var(--bg-muted)', border: 'var(--border-primary)' },
        ].map(({ label, value, color, bg, border }, idx) => (
          <motion.div
            key={label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.08 }}
            className="rounded-xl p-3 text-center border"
            style={{ background: bg, borderColor: border }}
          >
            <div className="text-2xl font-bold" style={{ color }}>{value}</div>
            <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--text-tertiary)' }}>{label}</div>
          </motion.div>
        ))}
      </div>

      {/* Google Sheets chip */}
      {sheetLog && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-5 flex items-center gap-2 text-sm rounded-xl px-4 py-3 border"
          style={
            sheetLog.kind === 'ok'    ? { background: 'var(--success-bg)', borderColor: 'rgba(79, 175, 125, 0.3)', color: 'var(--success-text)' } :
            sheetLog.kind === 'error' ? { background: 'var(--error-bg)', borderColor: 'rgba(192, 57, 43, 0.3)', color: 'var(--error-text)' } :
            { background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-tertiary)' }
          }
        >
          <span>📊</span>
          <span>Google Sheet: {sheetLog.msg}</span>
        </motion.div>
      )}

      {/* Mobile: card list */}
      <div className="space-y-2 md:hidden">
        {outcomes.map((o, idx) => (
          <motion.div
            key={o.rowIndex}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.03 }}
            className="rounded-xl px-4 py-3 border"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-primary)' }}
          >
            <div className="flex items-start justify-between gap-2 mb-1.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{o.productName}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                  {o.handle ? `@${o.handle}` : `Row ${o.rowIndex}`}
                  {o.categorySet && ` · ${o.categorySet}`}
                </p>
              </div>
              <StatusBadge status={o.status} />
            </div>
            <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--text-tertiary)' }}>
              {o.metafields.length > 0 && (
                <span>Metafields: {o.metafields.filter(m => m.status === 'ok').length}/{o.metafields.length}</span>
              )}
              <span>Channels: {o.channelsPublished}</span>
            </div>
            {adminLink(o.shopifyId) && (
              <a href={adminLink(o.shopifyId)!} target="_blank" rel="noopener noreferrer"
                className="inline-block text-xs font-medium mt-2 transition hover:opacity-70"
                style={{ color: 'var(--accent-yellow)' }}>
                View in Shopify admin ↗
              </a>
            )}
            {o.productError && (
              <p className="text-xs mt-1.5 flex items-start gap-1" style={{ color: 'var(--error-text)' }}>
                <span>·</span> {o.productError}
              </p>
            )}
          </motion.div>
        ))}
      </div>

      {/* Desktop: table */}
      <div className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
        <table className="w-full text-sm">
          <thead>
            <tr style={{ background: 'var(--bg-muted)' }}>
              {['Row', 'Product', 'Status', 'ID', 'Handle', 'Category', 'Metafields', 'Channels', ''].map(h => (
                <th key={h} className="px-4 py-3 text-left font-semibold text-xs uppercase tracking-wide whitespace-nowrap"
                  style={{ color: 'var(--text-tertiary)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {outcomes.map(o => {
              const mfOk = o.metafields.filter(m => m.status === 'ok').length
              return (
                <tr key={o.rowIndex} className="border-t transition-colors hover:bg-[var(--bg-muted)]" style={{ borderColor: 'var(--border-soft)' }}>
                  <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text-tertiary)' }}>{o.rowIndex}</td>
                  <td className="px-4 py-3 max-w-[200px]">
                    <p className="font-semibold truncate text-sm" style={{ color: 'var(--text-primary)' }}>{o.productName}</p>
                    {o.productError && (
                      <p className="text-xs truncate mt-0.5" style={{ color: 'var(--error-text)' }} title={o.productError}>{o.productError}</p>
                    )}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                  <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text-tertiary)' }}>{o.shopifyId ?? '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>{o.handle ?? '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>{o.categorySet ?? '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>{o.metafields.length ? `${mfOk}/${o.metafields.length}` : '—'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>{o.channelsPublished}</td>
                  <td className="px-4 py-3">
                    {adminLink(o.shopifyId) && (
                      <a href={adminLink(o.shopifyId)!} target="_blank" rel="noopener noreferrer"
                        className="text-xs font-medium whitespace-nowrap transition hover:opacity-70"
                        style={{ color: 'var(--accent-yellow)' }}>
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
        <motion.button
          onClick={downloadCsv}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-semibold border transition"
          style={{ borderColor: 'var(--success-text)', color: 'var(--success-text)', background: 'transparent' }}
        >
          📥 CSV
        </motion.button>
        <motion.button
          onClick={downloadExcel}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition"
          style={{ background: 'var(--success-alt)', boxShadow: '0 2px 10px rgba(79, 175, 125, 0.35)' }}
        >
          📊 Excel
        </motion.button>
        {e > 0 && (
          <motion.button
            onClick={() => dispatch({ type: 'RETRY_FAILED' })}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            className="flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition"
            style={{ background: 'var(--error-dark)', boxShadow: '0 2px 10px rgba(160, 58, 44, 0.35)' }}
          >
            Retry {e} failed row{e !== 1 ? 's' : ''}
          </motion.button>
        )}
        <motion.button
          onClick={() => dispatch({ type: 'RESET' })}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="btn-secondary flex items-center justify-center gap-2 flex-1 sm:flex-none px-5 py-2.5"
        >
          ↩ Upload another file
        </motion.button>
      </div>
    </Card>
    </div>
  )
}
