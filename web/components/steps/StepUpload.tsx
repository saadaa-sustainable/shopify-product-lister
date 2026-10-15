'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWizard } from '@/context/wizard';
import { parseExcel } from '@/lib/excel';
import FileDropZone from '@/components/ui/FileDropZone';
import FileInfo from '@/components/ui/FileInfoDisplay';
import { Panel } from '@/components/kit';
import PreviewTable from '@/components/steps/PreviewTable';
import { enrichRule, productTypeFromTitle, suggestTags } from '@/lib/enrichment';
import type { EnrichResult } from '@/lib/enrichment';
import { DEFAULT_TEMPLATE_SUFFIX, rowColour } from '@/lib/product-payload';
import { loadTaxonomyIndex, type TaxonomyIndex } from '@/lib/taxonomy-index';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle } from 'lucide-react';

const UPLOAD_TIPS = [
  'Download the template and fill in your product details.',
  'Each row is one product. Required: title, handle, base_price, sku.',
  'Step 2 checks every handle and metafield against Shopify.',
  'Products are created as drafts for review in Shopify.',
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
      product_type: productTypeFromTitle(title, rowColour(row)) || (row.product_type ?? ''),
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
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <div className="flex min-w-0 flex-col gap-3" style={{ flex: '999 1 440px' }}>
          {state.filename ? (
            <FileInfo
              filename={state.filename}
              rowCount={state.rows.length}
              onChangeFile={() => { setError(''); dispatch({ type: 'RESET' }); }}
            />
          ) : (
            <div
              className="flex flex-1 flex-col"
              onDragEnter={(e) => { e.preventDefault(); setDragDepth(d => d + 1); }}
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={() => setDragDepth(d => Math.max(0, d - 1))}
              onDrop={() => setDragDepth(0)}
            >
              <FileDropZone onDrop={onDropFile} dragging={dragging} loading={loading} accept=".xlsx" inputId="upload-file" />
            </div>
          )}

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                role="alert"
                className="text-sm rounded-[14px] px-4 py-3 flex items-center gap-2"
                style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <Panel glyph="clipboard" title="Before you upload" sub={`${UPLOAD_TIPS.length} things that save a re-run`} style={{ flex: '1 1 280px' }}>
          <ol className="m-0 flex list-none flex-col gap-[10px] p-0">
            {UPLOAD_TIPS.map((t, i) => (
              <li key={i} className="flex gap-[10px] text-[13px] leading-[1.45] text-[var(--k-ink-2)]">
                <span className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-[#161513] text-[11px] font-extrabold text-[#F0C61E]">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      {state.rows.length > 0 && (
        <Panel glyph="search" title="Preview" sub="The payload each row becomes — derived columns are filled in by the Lister" className="k-rise">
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
        </Panel>
      )}
    </div>
  );
}
