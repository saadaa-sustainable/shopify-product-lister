'use client'

import { useCallback, useState } from 'react'
import { useWizard } from '@/context/wizard'
import { parseExcel } from '@/lib/excel'
import Card from '@/components/ui/Card'
import HelpTips from '@/components/ui/HelpTips'

const UPLOAD_TIPS = [
  { icon: '📥', text: 'Download the sample template above and fill in your product details.' },
  { icon: '📋', text: 'Each row = one product. Required columns: title, handle, base_price, sku.' },
  { icon: '🔍', text: 'After uploading, Step 2 validates all handles and metafields against Shopify.' },
  { icon: '🤖', text: 'Step 3 uses AI to suggest categories and tags before sending to Shopify.' },
  { icon: '✅', text: 'Products are always created as DRAFT — review and publish in Shopify Admin.' },
  { icon: '📊', text: 'Every upload is logged to the Google Sheet for audit tracking.' },
]

export default function StepUpload() {
  const { state, dispatch } = useWizard()
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const processFile = useCallback(async (file: File) => {
    if (!file.name.endsWith('.xlsx')) { setError('Please upload an .xlsx file'); return }
    setLoading(true); setError('')
    try {
      const rows = await parseExcel(file)
      if (rows.length === 0) throw new Error('No product rows found in the file')
      dispatch({ type: 'LOAD_FILE', filename: file.name, rows })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to read file')
    } finally { setLoading(false) }
  }, [dispatch])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) processFile(file)
  }, [processFile])

  const onInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processFile(file)
    e.target.value = ''
  }

  return (
    <Card
      icon={
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/>
          <line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
      }
      title="Step 1 · Upload Excel"
      subtitle="Drop your products spreadsheet to get started"
    >

      <HelpTips tips={UPLOAD_TIPS} label="How does this work?" />

      {/* Template download */}
      <a
        href="/products_template.xlsx"
        download
        className="btn flex items-center gap-3 w-full mb-5 px-4 py-3 rounded-xl border text-sm font-medium"
        style={{
          background: 'var(--surface2)',
          borderColor: 'var(--border2)',
          color: 'var(--text)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: 'rgba(5,150,105,0.12)', border: '1px solid rgba(5,150,105,0.22)', color: '#059669' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm" style={{ color: 'var(--text)' }}>Download sample template</p>
          <p className="text-xs" style={{ color: 'var(--text3)' }}>Fill this Excel and upload below</p>
        </div>
        <span className="text-xs font-medium px-2 py-1 rounded-lg" style={{ background: 'var(--surface3)', color: 'var(--text3)' }}>.xlsx</span>
      </a>

      {state.filename ? (
        /* File loaded state */
        <div
          className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl px-4 py-4 border"
          style={{ background: 'var(--accent-soft)', borderColor: 'rgba(146,64,14,0.28)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: 'var(--accent-soft)', border: '1px solid rgba(146,64,14,0.22)', color: 'var(--accent)' }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>{state.filename}</p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text2)' }}>
                {state.rows.length} product{state.rows.length !== 1 ? 's' : ''} ready to process
              </p>
            </div>
          </div>
          <button
            onClick={() => dispatch({ type: 'RESET' })}
            className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border transition hover:opacity-80"
            style={{ color: 'var(--text2)', borderColor: 'var(--border2)', background: 'var(--surface2)' }}
          >
            Change file
          </button>
        </div>
      ) : (
        /* Drop zone */
        <label
          className="flex flex-col items-center justify-center text-center cursor-pointer rounded-2xl border-2 border-dashed px-6 py-12 transition-all duration-200"
          style={{
            borderColor: dragging ? 'var(--accent)' : 'var(--border2)',
            background: dragging ? 'var(--accent-soft)' : 'var(--surface2)',
            transform: dragging ? 'scale(1.01)' : 'scale(1)',
          }}
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input type="file" accept=".xlsx" onChange={onInput} className="sr-only" />
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4 transition-all duration-200"
            style={{
              background: dragging ? 'var(--accent-soft)' : 'var(--surface3)',
              color: dragging ? 'var(--accent)' : 'var(--text3)',
              transform: dragging ? 'scale(1.12)' : 'scale(1)',
              border: '1px solid var(--border2)',
            }}
          >
            {loading ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7 animate-spin">
                <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-7 h-7">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
            )}
          </div>
          <p className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>
            {loading ? 'Reading file…' : dragging ? 'Release to upload' : 'Drop your Excel file here'}
          </p>
          <p className="text-xs mb-5" style={{ color: 'var(--text3)' }}>
            {loading ? 'Parsing rows…' : 'Supports .xlsx format only'}
          </p>
          {!loading && (
            <span
              className="btn btn-accent px-5 py-2.5 rounded-xl text-white text-sm font-semibold"
            >
              Browse file
            </span>
          )}
        </label>
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2.5 text-sm rounded-xl px-4 py-3 border border-red-500/25 bg-red-50 animate-in" style={{ color: '#dc2626' }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 mt-0.5 flex-shrink-0">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          {error}
        </div>
      )}

      {/* Preview */}
      {state.rows.length > 0 && (
        <div className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold" style={{ color: 'var(--text2)' }}>Preview</p>
            <p className="text-xs" style={{ color: 'var(--text3)' }}>First 5 rows</p>
          </div>
          <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
            <table className="text-xs w-full">
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {Object.keys(state.rows[0]).slice(0, 5).map(k => (
                    <th key={k} className="px-3 py-2.5 text-left font-semibold whitespace-nowrap" style={{ color: 'var(--text2)' }}>{k}</th>
                  ))}
                  {Object.keys(state.rows[0]).length > 5 && (
                    <th className="px-3 py-2.5" style={{ color: 'var(--text3)' }}>+{Object.keys(state.rows[0]).length - 5} more</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {state.rows.slice(0, 5).map((row, i) => (
                  <tr key={i} className="border-t" style={{ borderColor: 'var(--border)' }}>
                    {Object.values(row).slice(0, 5).map((v, j) => (
                      <td key={j} className="px-3 py-2 truncate max-w-[160px]" style={{ color: 'var(--text)' }}>{v || '—'}</td>
                    ))}
                    {Object.keys(row).length > 5 && <td className="px-3 py-2" style={{ color: 'var(--text3)' }}>…</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  )
}
