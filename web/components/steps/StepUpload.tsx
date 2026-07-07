'use client';

import { useCallback, useState } from 'react';
import { useWizard } from '@/context/wizard';
import { parseExcel } from '@/lib/excel';
import Skeleton from '@/components/ui/Skeleton';
import FileDropZone from '@/components/ui/FileDropZone';
import FileInfo from '@/components/ui/FileInfoDisplay';
import { Badge, StatusPill } from '@/components/ui';
import { motion, AnimatePresence } from 'framer-motion';
import { FileText, Download, ClipboardList, Search, Bot, CheckCircle2, FileSpreadsheet } from 'lucide-react';

const TIP_ICON = 'w-4 h-4 flex-shrink-0';

const UPLOAD_TIPS = [
  { icon: <Download className={TIP_ICON} aria-hidden="true" />, text: 'Download the sample template and fill in your product details.' },
  { icon: <ClipboardList className={TIP_ICON} aria-hidden="true" />, text: 'Each row = one product. Required: title, handle, base_price, sku.' },
  { icon: <Search className={TIP_ICON} aria-hidden="true" />, text: 'Step 2 validates all handles and metafields against Shopify.' },
  { icon: <Bot className={TIP_ICON} aria-hidden="true" />, text: 'Step 3 uses AI to suggest categories and tags.' },
  { icon: <CheckCircle2 className={TIP_ICON} aria-hidden="true" />, text: 'Products are created as DRAFT — review and publish in Shopify.' },
  { icon: <FileSpreadsheet className={TIP_ICON} aria-hidden="true" />, text: 'Every upload is logged to the Google Sheet.' },
];

export default function StepUpload() {
  const { state, dispatch } = useWizard();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const processFile = useCallback(async (file: File) => {
    if (!file.name.endsWith('.xlsx')) { setError('Please upload an .xlsx file'); return }
    setLoading(true); setError('');
    try {
      const rows = await parseExcel(file);
      if (rows.length === 0) throw new Error('No product rows found in the file');
      dispatch({ type: 'LOAD_FILE', filename: file.name, rows });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to read file');
    } finally { setLoading(false); }
  }, [dispatch]);

  const onDropFile = useCallback((file: File) => {
    setDragging(false);
    processFile(file);
  }, [processFile]);

  const onClick = useCallback(() => {
    const fileInput = document.querySelector('input[type="file"]');
    if (fileInput) (fileInput as HTMLInputElement).click();
  }, []);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 brand-gradient"
          style={{ boxShadow: '0 6px 18px -6px color-mix(in srgb, var(--reef-cyan) 45%, transparent)' }}
        >
          <FileText className="w-5 h-5 text-[var(--primary-foreground)]" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-bold text-base sm:text-lg leading-tight font-display" style={{ color: 'var(--text-primary)' }}>Step 1 · Upload Excel</h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-tertiary)' }}>Drop your products spreadsheet to get started</p>
        </div>
      </div>

      {/* Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        {/* Dropzone (hero) */}
        <div className="lg:col-span-2 solid-card p-4 sm:p-6 flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {state.filename ? (
              <FileInfo filename={state.filename} rowCount={state.rows.length} />
            ) : (
              <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}>
                <FileDropZone onDrop={onDropFile} onClick={onClick} dragging={dragging} loading={loading} accept=".xlsx" />
              </div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                role="alert"
                className="mt-4 text-sm rounded-xl px-4 py-3 flex items-center gap-2"
                style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 flex-shrink-0" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right rail: template + how-it-works */}
        <div className="lg:col-span-1 flex flex-col gap-3 sm:gap-4">
          <motion.a
            href="/products_template.xlsx"
            download
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="solid-card flex items-center gap-3 px-4 py-3.5 text-sm font-medium"
            style={{ color: 'var(--text-primary)' }}
          >
            <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'var(--success-bg)', border: '1px solid color-mix(in srgb, var(--success-mid) 30%, transparent)', color: 'var(--success-text)' }} aria-hidden="true">
              <Download className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>Download template</p>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Fill &amp; upload</p>
            </div>
            <Badge>.xlsx</Badge>
          </motion.a>

          <div className="solid-card p-4 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide mb-3" style={{ color: 'var(--text-secondary)' }}>How it works</p>
            <ul className="space-y-2.5">
              {UPLOAD_TIPS.map((t, i) => (
                <li key={i} className="flex items-start gap-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  <span className="mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{t.icon}</span>
                  <span className="leading-snug">{t.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Preview (full width) */}
        <div className="lg:col-span-3 solid-card p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Preview</p>
            {state.rows.length > 0 ? (
              <p className="text-xs tabular-nums font-mono" style={{ color: 'var(--text-tertiary)' }}>{state.rows.length} rows · scroll →</p>
            ) : (
              <StatusPill status="info" label="No data yet" />
            )}
          </div>
          <AnimatePresence mode="wait">
            {state.rows.length > 0 ? (
              <motion.div
                key="rows"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-x-auto rounded-xl border"
                style={{ borderColor: 'var(--border-primary)', maxHeight: '360px' }}
              >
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
                          <td key={j} className="px-3 py-2 whitespace-nowrap truncate" style={{ color: 'var(--text-primary)', maxWidth: '200px' }}>{String(v || '—')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="rounded-xl border p-3"
                style={{ borderColor: 'var(--border-primary)' }}
              >
                <Skeleton width="100%" height="16px" className="mb-2" />
                <Skeleton width="80%" height="16px" className="mb-2" />
                <Skeleton width="60%" height="16px" />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
