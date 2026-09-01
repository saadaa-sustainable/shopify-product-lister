'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWizard } from '@/context/wizard';
import { parseExcel } from '@/lib/excel';
import FileDropZone from '@/components/ui/FileDropZone';
import FileInfo from '@/components/ui/FileInfoDisplay';
import { Badge, EmptyState, StatusPill } from '@/components/ui';
import PreviewTable from '@/components/steps/PreviewTable';
import { enrichRule, productTypeFromTitle, suggestTags } from '@/lib/enrichment';
import type { EnrichResult } from '@/lib/enrichment';
import { DEFAULT_TEMPLATE_SUFFIX } from '@/lib/product-payload';
import { loadTaxonomyIndex, type TaxonomyIndex } from '@/lib/taxonomy-index';
import { motion, AnimatePresence } from 'framer-motion';
import { stagger } from '@/lib/motion';
import { AlertCircle, FileText, Download, ClipboardList, Search, CheckCircle2, FileSpreadsheet } from 'lucide-react';

const TIP_ICON = 'w-4 h-4 flex-shrink-0';

const UPLOAD_TIPS = [
  { icon: <Download className={TIP_ICON} aria-hidden="true" />, text: 'Download the sample template and fill in your product details.' },
  { icon: <ClipboardList className={TIP_ICON} aria-hidden="true" />, text: 'Each row = one product. Required: title, handle, base_price, sku.' },
  { icon: <Search className={TIP_ICON} aria-hidden="true" />, text: 'Step 2 validates all handles and metafields against Shopify.' },
  { icon: <CheckCircle2 className={TIP_ICON} aria-hidden="true" />, text: 'Products are created as drafts for review in Shopify.' },
];

export default function StepUpload() {
  const { state, dispatch } = useWizard();
  const [dragDepth, setDragDepth] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const dragging = dragDepth > 0;
  const [enriched, setEnriched] = useState<Record<string, EnrichResult>>({});
  // Null until the shared master loads (or if it is unreachable) — suggestTags
  // then falls back to the built-in tables rather than tagging nothing.
  const [taxonomy, setTaxonomy] = useState<TaxonomyIndex | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    loadTaxonomyIndex().then(idx => { if (!cancelled && idx) setTaxonomy(idx) });
    return () => { cancelled = true };
  }, []);

  // The preview must show the tags the upload will actually create, and those
  // depend on the same /api/enrich category the upload asks for. Resolve it per
  // unique title up front; the route caches, so the upload pass costs nothing.
  useEffect(() => {
    if (state.rows.length === 0) { setEnriched({}); return; }
    const titles = [...new Set(
      state.rows.map(r => r.product_name?.trim()).filter((t): t is string => !!t),
    )];
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(titles.map(async title => {
        try {
          const res = await fetch('/api/enrich', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title }),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return [title, (await res.json()) as EnrichResult] as const;
        } catch {
          return [title, enrichRule(title)] as const;
        }
      }));
      if (!cancelled) setEnriched(Object.fromEntries(entries));
    })();
    return () => { cancelled = true };
  }, [state.rows]);

  // Sheet columns overlaid with what the lister derives, so the preview is the
  // payload rather than the spreadsheet.
  const displayRows = useMemo(() => state.rows.map((row, i) => {
    const title = row.product_name?.trim() ?? '';
    return {
      ...row,
      product_type: productTypeFromTitle(title) || (row.product_type ?? ''),
      tags: suggestTags(title, row.tags ?? '', enriched[title], row.fit ?? '', taxonomy).join(', '),
      theme_template: state.templateSuffixes[i] ?? DEFAULT_TEMPLATE_SUFFIX,
    };
  }), [state.rows, enriched, state.templateSuffixes, taxonomy]);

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
    setDragDepth(0);
    processFile(file);
  }, [processFile]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 brand-gradient"
        >
          <FileText className="w-5 h-5 text-[var(--primary-foreground)]" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-bold text-base sm:text-lg leading-tight font-display" style={{ color: 'var(--text-primary)' }}>Upload spreadsheet</h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-tertiary)' }}>Drop your products spreadsheet to get started</p>
        </div>
      </div>

      {/* Bento */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        {/* Dropzone (hero) */}
        <div className="lg:col-span-2 solid-card p-4 sm:p-6 flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {state.filename ? (
              <FileInfo
                filename={state.filename}
                rowCount={state.rows.length}
                onChangeFile={() => { setError(''); dispatch({ type: 'RESET' }); }}
              />
            ) : (
              <div
                onDragEnter={(e) => { e.preventDefault(); setDragDepth(d => d + 1); }}
                onDragOver={(e) => e.preventDefault()}
                onDragLeave={() => setDragDepth(d => Math.max(0, d - 1))}
                onDrop={() => setDragDepth(0)}
              >
                <FileDropZone onDrop={onDropFile} dragging={dragging} loading={loading} accept=".xlsx" />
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
                <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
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
            <p className="text-xs font-semibold mb-3" style={{ color: 'var(--text-secondary)' }}>Before you upload</p>
            <motion.ul className="space-y-2.5" variants={stagger.container} initial="hidden" animate="visible">
              {UPLOAD_TIPS.map((t, i) => (
                <motion.li key={i} variants={stagger.item} className="flex items-start gap-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  <span className="mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{t.icon}</span>
                  <span className="leading-snug">{t.text}</span>
                </motion.li>
              ))}
            </motion.ul>
          </div>
        </div>

        {/* Preview (full width) */}
        <div className="lg:col-span-3 solid-card p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Preview</p>
            {state.rows.length === 0 && <StatusPill status="info" label="No data yet" />}
          </div>
          <AnimatePresence mode="wait">
            {state.rows.length > 0 ? (
              <motion.div
                key="rows"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <PreviewTable
                  rows={displayRows}
                  derivedColumns={['product_type', 'tags', 'theme_template']}
                  editableColumn={{
                    key: 'theme_template',
                    options: [
                      { value: DEFAULT_TEMPLATE_SUFFIX, label: 'Pre-launch' },
                      { value: '', label: 'Default product' },
                    ],
                    onChange: (rowIdx, suffix) =>
                      dispatch({ type: 'SET_TEMPLATE_SUFFIX', rowIdx, suffix }),
                  }}
                />
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="rounded-xl border"
                style={{ borderColor: 'var(--border-primary)' }}
              >
                <EmptyState
                  icon={<FileSpreadsheet className="h-7 w-7" aria-hidden="true" />}
                  title="No spreadsheet loaded"
                  hint="Choose the template above or upload your completed .xlsx file."
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
