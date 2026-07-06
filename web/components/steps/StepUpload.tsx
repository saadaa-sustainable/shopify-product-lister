'use client';

import { useCallback, useState } from 'react';
import { useWizard } from '@/context/wizard';
import { useBrand } from '@/context/brand';
import { parseExcel } from '@/lib/excel';
import Card from '@/components/ui/Card';
import HelpTips from '@/components/ui/HelpTips';
import Skeleton from '@/components/ui/Skeleton';
import FileInfo from '@/components/ui/FileInfoDisplay';
import { motion, AnimatePresence } from 'framer-motion';
import { fadeUp, stagger, spring } from '@/lib/motion';
import { IconUpload, IconFile, IconAlert, IconLoader } from '@/components/ui/icons';

const UPLOAD_TIPS = [
  { icon: '01', text: 'Download the sample template above and fill in your product details.' },
  { icon: '02', text: 'Each row = one product. Required columns: title, handle, base_price, sku.' },
  { icon: '03', text: 'After uploading, Step 2 validates all handles and metafields against Shopify.' },
  { icon: '04', text: 'Step 3 uses AI to suggest categories and tags before sending to Shopify.' },
  { icon: '05', text: 'Products are always created as DRAFT — review and publish in Shopify Admin.' },
  { icon: '06', text: 'Every upload is logged to the Google Sheet for audit tracking.' },
];

export default function StepUpload() {
  const { state, dispatch } = useWizard();
  const brand = useBrand();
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

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  }, [processFile]);

  const onClick = useCallback(() => {
    // Trigger file input click
    const fileInput = document.querySelector('input[type="file"]');
    if (fileInput) {
      (fileInput as HTMLInputElement).click();
    }
  }, []);

  const onInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  return (
    <Card icon={<IconUpload size={18} />} title="Step 1 · Upload Excel" subtitle="Drop your products spreadsheet to get started">
      <motion.div variants={stagger()} initial="hidden" animate="visible">
        <motion.div variants={fadeUp} className="mb-3 sm:mb-4">
          <HelpTips tips={UPLOAD_TIPS} label="How does this work?" />
        </motion.div>

        {/* Template download */}
        <motion.a
          variants={fadeUp}
          href={brand.templateFile}
          download
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.97 }}
          transition={spring}
          className="flex items-center gap-2 sm:gap-3 w-full mb-3 sm:mb-5 px-3 sm:px-4 py-2.5 sm:py-3 rounded-[10px] border text-xs sm:text-sm font-medium"
          style={{
            background: 'var(--bg-muted)',
            borderColor: 'var(--border-mid)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent-text)' }}
          >
            <IconFile size={16} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>Download template</p>
            <p className="microlabel mt-0.5">Fill &amp; upload below</p>
          </div>
          <span className="badge" style={{ background: 'var(--bg-ecru)', color: 'var(--text-tertiary)' }}>.xlsx</span>
        </motion.a>
      </motion.div>

      {/* File info or drop zone */}
      <AnimatePresence mode="wait">
        {state.filename ? (
          <FileInfo filename={state.filename} rowCount={state.rows.length} />
        ) : (
          <motion.label
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={spring}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={onClick}
            className="panel-hud spotlight flex flex-col items-center justify-center text-center cursor-pointer rounded-xl sm:rounded-2xl border-2 border-dashed px-4 sm:px-6 py-8 sm:py-12"
            style={{
              borderColor: dragging ? 'var(--accent)' : 'var(--border-mid)',
              background: dragging ? 'var(--accent-soft)' : 'transparent',
              transition: 'border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out)',
            }}
          >
            <input type="file" accept=".xlsx" onChange={onInput} className="sr-only" />
            <motion.div
              animate={{ scale: dragging ? 1.15 : 1 }}
              transition={spring}
              className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center mb-3"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              {loading ? <IconLoader size={22} className="spin" /> : <IconUpload size={22} />}
            </motion.div>
            <p className="text-sm sm:text-base font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
              {loading ? 'Reading file…' : dragging ? 'Release to upload' : 'Drop Excel here'}
            </p>
            <p className="microlabel mb-3">
              {loading ? 'Parsing' : '.xlsx only'}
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
            className="tag tag-error mt-4 w-full px-3 py-2"
          >
            <IconAlert size={14} className="flex-shrink-0" /> {error}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Preview with skeleton loader */}
      <AnimatePresence>
        {state.rows.length > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-5"
          >
            <div className="flex items-center justify-between mb-2">
              <p className="microlabel">Preview</p>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                <span className="mono-num">{state.rows.length}</span> rows · scroll →
              </p>
            </div>
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-primary)', maxHeight: '360px' }}>
              <table className="text-xs" style={{ minWidth: 'max-content' }}>
                <thead className="sticky top-0">
                  <tr style={{ background: 'var(--bg-muted)' }}>
                    {Object.keys(state.rows[0]).map(k => (
                      <th key={k} className="microlabel px-3 py-2.5 text-left whitespace-nowrap">{k}</th>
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
            </div>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-5"
          >
            <div className="flex items-center justify-between mb-2">
              <p className="microlabel">Preview</p>
              <p className="microlabel">{loading ? 'Parsing' : 'No data yet'}</p>
            </div>
            <div className="rounded-xl border" style={{ borderColor: 'var(--border-primary)' }}>
              {loading ? (
                <div className="p-3 space-y-2">
                  <Skeleton width="100%" height="28px" />
                  <Skeleton width="100%" height="16px" />
                  <Skeleton width="86%" height="16px" />
                  <Skeleton width="64%" height="16px" />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center">
                  <span style={{ color: 'var(--text-tertiary)' }}><IconFile size={22} /></span>
                  <p className="microlabel">No data yet</p>
                  <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>Row preview appears here once you drop an .xlsx file.</p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
