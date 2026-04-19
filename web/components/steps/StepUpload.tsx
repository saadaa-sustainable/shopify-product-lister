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
    <Card icon="📄" title="Step 1 · Upload Excel" subtitle="Drop your products spreadsheet to get started">

      <HelpTips tips={UPLOAD_TIPS} label="How does this work?" />

      {/* Template download */}
      <a
        href="/products_template.xlsx"
        download
        className="flex items-center gap-3 w-full mb-5 px-4 py-3 rounded-xl border text-sm font-medium transition-all hover:opacity-80 active:scale-[0.99]"
        style={{
          background: 'var(--surface2)',
          borderColor: 'var(--border2)',
          color: 'var(--text)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center text-base flex-shrink-0"
          style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.25)' }}
        >
          📥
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
          style={{ background: 'rgba(99,102,241,0.08)', borderColor: 'rgba(99,102,241,0.3)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
              style={{ background: 'var(--accent-soft)', border: '1px solid rgba(99,102,241,0.25)' }}
            >
              📊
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
          <div className="text-4xl mb-4 transition-transform" style={{ transform: dragging ? 'scale(1.15)' : 'scale(1)' }}>
            {loading ? '⏳' : dragging ? '✨' : '📂'}
          </div>
          <p className="text-base font-semibold mb-1" style={{ color: 'var(--text)' }}>
            {loading ? 'Reading file…' : dragging ? 'Release to upload' : 'Drop your Excel file here'}
          </p>
          <p className="text-xs mb-5" style={{ color: 'var(--text3)' }}>
            {loading ? 'Parsing rows…' : 'Supports .xlsx format only'}
          </p>
          {!loading && (
            <span
              className="px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition-all hover:opacity-90"
              style={{ background: 'var(--accent)', boxShadow: '0 2px 12px rgba(99,102,241,0.4)' }}
            >
              Browse file
            </span>
          )}
        </label>
      )}

      {error && (
        <p className="mt-4 text-sm text-red-400 rounded-xl px-4 py-3 border border-red-900/30 bg-red-900/15 flex items-center gap-2">
          <span>⚠️</span> {error}
        </p>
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
