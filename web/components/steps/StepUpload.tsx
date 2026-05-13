'use client'

import { useCallback, useState } from 'react'
import { useWizard } from '@/context/wizard'
import { parseExcel } from '@/lib/excel'
import Card from '@/components/ui/Card'
import HelpTips from '@/components/ui/HelpTips'
import { motion, AnimatePresence } from 'framer-motion'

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

      <div className="mb-3 sm:mb-4">
        <HelpTips tips={UPLOAD_TIPS} label="How does this work?" />
      </div>

      {/* Template download */}
      <motion.a
        href="/products_template.xlsx"
        download
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        className="flex items-center gap-2 sm:gap-3 w-full mb-3 sm:mb-5 px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg sm:rounded-xl border text-xs sm:text-sm font-medium"
        style={{
          background: 'var(--bg-muted)',
          borderColor: 'var(--border-mid)',
          color: 'var(--text-primary)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm sm:text-base flex-shrink-0"
          style={{ background: 'var(--success-bg)', border: '1px solid rgba(79, 175, 125, 0.25)' }}
        >
          📥
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>Download template</p>
          <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>Fill & upload below</p>
        </div>
        <span className="text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg" style={{ background: 'var(--bg-ecru)', color: 'var(--text-tertiary)' }}>.xlsx</span>
      </motion.a>

      <AnimatePresence mode="wait">
        {state.filename ? (
          /* File loaded state */
          <motion.div
            key="loaded"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-3 rounded-lg sm:rounded-xl px-3 sm:px-4 py-3 sm:py-4 border"
            style={{ background: 'var(--accent-warm-tint)', borderColor: 'rgba(240, 198, 30, 0.3)' }}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center text-base sm:text-xl flex-shrink-0"
                style={{ background: 'rgba(240, 198, 30, 0.2)', border: '1px solid rgba(240, 198, 30, 0.35)' }}
              >
                📊
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{state.filename}</p>
                <p className="text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {state.rows.length} product{state.rows.length !== 1 ? 's' : ''} ready
                </p>
              </div>
            </div>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => dispatch({ type: 'RESET' })}
              className="btn-secondary flex-shrink-0 text-[10px] sm:text-xs px-2.5 sm:px-3 py-1 sm:py-1.5"
            >
              Change
            </motion.button>
          </motion.div>
        ) : (
          /* Drop zone */
          <motion.label
            key="dropzone"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-col items-center justify-center text-center cursor-pointer rounded-xl sm:rounded-2xl border-2 border-dashed px-4 sm:px-6 py-8 sm:py-12 transition-all duration-200"
            style={{
              borderColor: dragging ? 'var(--accent-yellow)' : 'var(--border-mid)',
              background: dragging ? 'var(--accent-warm-tint)' : 'transparent',
              transform: dragging ? 'scale(1.01)' : 'scale(1)',
            }}
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input type="file" accept=".xlsx" onChange={onInput} className="sr-only" />
            <motion.div
              animate={{ scale: dragging ? 1.15 : 1 }}
              className="text-2xl sm:text-4xl mb-2 sm:mb-4"
            >
              {loading ? '⏳' : dragging ? '✨' : '📂'}
            </motion.div>
            <p className="text-sm sm:text-base font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
              {loading ? 'Reading file…' : dragging ? 'Release to upload' : 'Drop Excel here'}
            </p>
            <p className="text-[10px] sm:text-xs mb-3 sm:mb-5" style={{ color: 'var(--text-tertiary)' }}>
              {loading ? 'Parsing…' : '.xlsx only'}
            </p>
            {!loading && (
              <span className="btn-primary px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm">
                Browse file
              </span>
            )}
          </motion.label>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mt-4 text-sm rounded-xl px-4 py-3 flex items-center gap-2"
            style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
          >
            <span>⚠️</span> {error}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Preview */}
      <AnimatePresence>
        {state.rows.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-5"
          >
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>Preview</p>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>{state.rows.length} rows · scroll →</p>
            </div>
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-primary)', maxHeight: '360px' }}>
              <table className="text-xs" style={{ minWidth: 'max-content' }}>
                <thead className="sticky top-0">
                  <tr style={{ background: 'var(--bg-muted)' }}>
                    {Object.keys(state.rows[0]).map(k => (
                      <th key={k} className="px-3 py-2.5 text-left font-semibold whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.rows.map((row, i) => (
                    <tr key={i} className="border-t" style={{ borderColor: 'var(--border-soft)' }}>
                      {Object.values(row).map((v, j) => (
                        <td key={j} className="px-3 py-2 whitespace-nowrap max-w-[200px] truncate" style={{ color: 'var(--text-primary)' }}>{String(v || '—')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  )
}
