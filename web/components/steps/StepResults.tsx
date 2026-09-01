'use client'

import { useEffect, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import Card from '@/components/ui/Card'
import { Button, StatusPill } from '@/components/ui'
import { motion } from 'framer-motion'
import { listRow, gridContainer } from '@/lib/motion'
import { FileSpreadsheet, Download, Undo2, ExternalLink } from 'lucide-react'

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]

const STATUS_MAP: Record<UploadOutcome['status'], { status: 'success' | 'warning' | 'error' | 'info'; label: string }> = {
  success: { status: 'success', label: 'Success' },
  partial: { status: 'warning', label: 'Partial' },
  error:   { status: 'error',   label: 'Failed' },
  skipped: { status: 'info',    label: 'Skipped' },
}

function OutcomePill({ status }: { status: UploadOutcome['status'] }) {
  const { status: pillStatus, label } = STATUS_MAP[status]
  return <StatusPill status={pillStatus} label={label} />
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
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const timeout = window.setTimeout(
        () => cardRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }),
        100,
      )
      return () => window.clearTimeout(timeout)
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
    <Card icon={<FileSpreadsheet className="w-5 h-5" aria-hidden="true" />} title="Upload results" subtitle="Review each product outcome, retry failures, or export the run.">

      {/* Stats grid — glass summary cards */}
      <motion.div
        variants={gridContainer(4)}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6"
      >
        {[
          { label: 'Created', value: s, color: 'var(--success-text)', bg: 'var(--success-bg)',  border: 'color-mix(in srgb, var(--success-mid) 25%, transparent)' },
          { label: 'Partial', value: p, color: 'var(--warning-text)', bg: 'var(--warning-bg)',  border: 'var(--warning-border)' },
          { label: 'Failed',  value: e, color: 'var(--error-text)', bg: 'var(--error-bg)', border: 'color-mix(in srgb, var(--error-mid) 25%, transparent)' },
          { label: 'Total',   value: outcomes.length, color: 'var(--text-primary)', bg: 'var(--bg-muted)', border: 'var(--border-primary)' },
        ].map(({ label, value, color, bg, border }) => (
          <motion.div
            key={label}
            variants={listRow}
            className="rounded-xl p-3 text-center border"
            style={{ background: bg, borderColor: border }}
          >
            <div className="text-2xl font-bold tabular-nums font-mono" style={{ color }}>{value}</div>
            <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--text-tertiary)' }}>{label}</div>
          </motion.div>
        ))}
      </motion.div>

      {/* Google Sheets chip */}
      {sheetLog && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="mb-6 flex items-center gap-2 text-sm rounded-xl px-4 py-3 border"
          style={
            sheetLog.kind === 'ok'    ? { background: 'var(--success-bg)', borderColor: 'color-mix(in srgb, var(--success-mid) 35%, transparent)', color: 'var(--success-text)' } :
            sheetLog.kind === 'error' ? { background: 'var(--error-bg)', borderColor: 'color-mix(in srgb, var(--error-mid) 35%, transparent)', color: 'var(--error-text)' } :
            { background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-tertiary)' }
          }
        >
          <FileSpreadsheet className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span>Google Sheet: {sheetLog.msg}</span>
        </motion.div>
      )}

      {/* Mobile: card list — spring-staggered result rows */}
      <motion.div
        variants={gridContainer(outcomes.length)}
        initial="hidden"
        animate="visible"
        className="space-y-2 md:hidden"
      >
        {outcomes.map(o => (
          <motion.div
            key={o.rowIndex}
            variants={listRow}
            className="rounded-xl px-4 py-3 border"
            style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)' }}
          >
            <div className="flex items-start justify-between gap-2 mb-1.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{o.productName}</p>
                <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                  {o.handle ? `@${o.handle}` : `Row ${o.rowIndex}`}
                  {o.categorySet && `, ${o.categorySet}`}
                </p>
              </div>
              <OutcomePill status={o.status} />
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
              {o.metafields.length > 0 && (
                <span>Metafields: {o.metafields.filter(m => m.status === 'ok').length}/{o.metafields.length}</span>
              )}
              <span>Channels: {o.channelsPublished}</span>
              {o.familySync && (
                <span
                  title={o.familySync.error ?? `${o.familySync.updated} sibling(s) rewritten`}
                  style={o.familySync.error ? { color: 'var(--error-text)' } : undefined}
                >
                  Family {o.familySync.code}: {o.familySync.error ? 'sync failed' : `${o.familySync.members} linked`}
                </span>
              )}
            </div>
            {adminLink(o.shopifyId) && (
              <a href={adminLink(o.shopifyId)!} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium mt-2 transition hover:opacity-70"
                style={{ color: 'var(--text-link)' }}>
                View in Shopify admin
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            {o.productError && (
              <p className="text-xs mt-1.5 flex items-start gap-1" style={{ color: 'var(--error-text)' }}>
                <span aria-hidden="true">-</span> {o.productError}
              </p>
            )}
          </motion.div>
        ))}
      </motion.div>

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
          <motion.tbody variants={gridContainer(outcomes.length)} initial="hidden" animate="visible">
            {outcomes.map(o => {
              const mfOk = o.metafields.filter(m => m.status === 'ok').length
              return (
                <motion.tr key={o.rowIndex} variants={listRow} className="border-t transition-colors hover:bg-[var(--bg-muted)]" style={{ borderColor: 'var(--border-soft)' }}>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text-tertiary)' }}>{o.rowIndex}</td>
                  <td className="px-4 py-3 max-w-[200px]">
                    <p className="font-semibold truncate text-sm" style={{ color: 'var(--text-primary)' }}>{o.productName}</p>
                    {o.productError && (
                      <p className="text-xs truncate mt-0.5" style={{ color: 'var(--error-text)' }} title={o.productError}>{o.productError}</p>
                    )}
                  </td>
                  <td className="px-4 py-3"><OutcomePill status={o.status} /></td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text-tertiary)' }}>{o.shopifyId ?? '-'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>{o.handle ?? '-'}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>{o.categorySet ?? '-'}</td>
                  <td className="px-4 py-3 text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>{o.metafields.length ? `${mfOk}/${o.metafields.length}` : '-'}</td>
                  <td className="px-4 py-3 text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>{o.channelsPublished}</td>
                  <td className="px-4 py-3">
                    {adminLink(o.shopifyId) && (
                      <a href={adminLink(o.shopifyId)!} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap transition hover:opacity-70"
                        style={{ color: 'var(--text-link)' }}>
                        View
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </td>
                </motion.tr>
              )
            })}
          </motion.tbody>
        </table>
      </div>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-3 mt-6">
        <Button
          variant="secondary"
          className="flex-1 sm:flex-none"
          onClick={downloadCsv}
          icon={<Download className="w-4 h-4" aria-hidden="true" />}
        >
          CSV
        </Button>
        <Button
          variant="secondary"
          className="flex-1 sm:flex-none"
          onClick={downloadExcel}
          icon={<FileSpreadsheet className="w-4 h-4" aria-hidden="true" />}
        >
          Excel
        </Button>
        {e > 0 && (
          <Button
            variant="primary"
            className="flex-1 sm:flex-none"
            onClick={() => dispatch({ type: 'RETRY_FAILED' })}
          >
            Retry {e} failed row{e !== 1 ? 's' : ''}
          </Button>
        )}
        <Button
          variant={e > 0 ? 'secondary' : 'primary'}
          className="flex-1 sm:flex-none"
          onClick={() => dispatch({ type: 'RESET' })}
          icon={<Undo2 className="w-4 h-4" aria-hidden="true" />}
        >
          Upload another file
        </Button>
      </div>
    </Card>
    </div>
  )
}
