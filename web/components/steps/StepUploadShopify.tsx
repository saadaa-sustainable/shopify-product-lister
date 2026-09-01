'use client'

import { useEffect, useState, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import { suggestTags } from '@/lib/enrichment'
import { familyCodeFromTags } from '@/lib/family-variants'
import { loadTaxonomyIndex, type TaxonomyIndex } from '@/lib/taxonomy-index'
import Card from '@/components/ui/Card'
import { Button } from '@/components/ui'
import { Modal } from '@/components/ui/Modal'
import PublishProgress from './PublishProgress'
import VariantRow from './VariantRow'
import { parseSkuMap, DEFAULT_TEMPLATE_SUFFIX } from '@/lib/product-payload'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, CheckCircle2, PackageCheck } from 'lucide-react'

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]

const PHASE_LABELS = ['', 'Creating product…', 'Setting metafields…', 'Setting category…', 'Publishing to channels…', 'Done']
// Upload several products concurrently. Bounded low so we don't slam Shopify's
// GraphQL cost bucket; the client's 429/THROTTLED backoff absorbs the rest.
const UPLOAD_CONCURRENCY = 4

export default function StepUploadShopify() {
  const { state, dispatch } = useWizard()
  const [showConfirm, setShowConfirm] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [doneRows, setDoneRows] = useState(0)
  const [currentPhase, setCurrentPhase] = useState(0)
  const [phaseMessage, setPhaseMessage] = useState('')
  const [currentProduct, setCurrentProduct] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkDone, setCheckDone] = useState(false)
  const [conflicts, setConflicts] = useState<Array<{ title: string; conflictingSku: string; reason: 'sku_and_title' | 'title_only' }>>([])
  const abortRef = useRef<AbortController | null>(null)
  // Held in a ref so the upload workers read it without re-creating runUpload.
  const taxonomyRef = useRef<TaxonomyIndex | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    loadTaxonomyIndex().then(idx => { if (!cancelled && idx) taxonomyRef.current = idx })
    return () => { cancelled = true }
  }, [])

  const val = state.validation
  const allOk = val?.every(r => r.issues.length === 0) ?? false

  const total = state.rows.length
  const pct = total ? Math.min(100, Math.round((doneRows / total) * 100)) : 0

  async function runDuplicateCheck() {
    setChecking(true)
    setConflicts([])
    try {
      const products = state.rows.map((row, rowIdx) => {
        const skuRaw = row.sku?.trim()
        const genSkus = state.generatedSkus[rowIdx]
        const optionVals = row.option_values?.trim()
        const sizes = optionVals ? optionVals.split(',').map(v => v.trim()).filter(Boolean) : []

        let skus: string[] = []
        if (skuRaw) {
          const map = parseSkuMap(skuRaw, sizes)
          skus = Object.values(map)
        } else if (genSkus) {
          skus = Object.values(genSkus)
        }
        return { title: row.product_name?.trim() ?? '', skus }
      })

      const res = await fetch('/api/shopify/check-duplicates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products }),
      })
      if (!res.ok) throw new Error(`Check failed: HTTP ${res.status}`)
      const { conflicts: found } = await res.json()
      setConflicts(found)
      setCheckDone(true)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setChecking(false)
    }
  }

  async function runUpload() {
    setCheckDone(false)
    setConflicts([])
    setShowConfirm(false)
    setUploading(true)
    setDoneRows(0)
    setCurrentPhase(0)
    setPhaseMessage('')
    setError('')
    const outcomes: UploadOutcome[] = []
    // rowIndex → style-code tag, for the end-of-batch colour-family sync.
    const familyByRow = new Map<number, string>()
    abortRef.current = new AbortController()
    const signal = abortRef.current.signal

    // Bounded worker pool: up to UPLOAD_CONCURRENCY rows in flight at once.
    // Each worker pulls the next index, enriches, then uploads. Order is
    // preserved downstream by sorting on rowIndex. setDoneRows uses a functional
    // update so concurrent completions count correctly.
    let nextIndex = 0
    async function worker() {
      while (true) {
        if (signal.aborted) return
        const i = nextIndex++
        if (i >= state.rows.length) return
        const row = state.rows[i]
        const name = row.product_name?.trim() || `Row ${i + 2}`
        setCurrentProduct(name)

        let suggestedCategory = ''
        let enrichedTags: string[] = []
        try {
          const enrichRes = await fetch('/api/enrich', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: row.product_name }),
            signal,
          })
          const enriched = await enrichRes.json()
          suggestedCategory = enriched.category ?? ''
          enrichedTags = suggestTags(row.product_name ?? '', row.tags ?? '', enriched, row.fit ?? '', taxonomyRef.current)
        } catch {
          if (signal.aborted) return
          enrichedTags = suggestTags(row.product_name ?? '', row.tags ?? '', undefined, row.fit ?? '', taxonomyRef.current)
        }

        const outcome = await uploadRowSSE(
          row, i + 2, suggestedCategory, enrichedTags,
          state.generatedSkus[i] ?? {},
          state.templateSuffixes[i] ?? DEFAULT_TEMPLATE_SUFFIX,
          signal,
          (phase, message) => { setCurrentPhase(phase); setPhaseMessage(message) },
        )
        outcomes.push(outcome)
        const familyCode = familyCodeFromTags(enrichedTags)
        if (familyCode && outcome.shopifyId) familyByRow.set(outcome.rowIndex, familyCode)
        setDoneRows(d => d + 1)
      }
    }

    // After the batch: one sync per colour family, ids passed explicitly in
    // sheet order. Shopify's tag search lags creation, and rows upload
    // concurrently, so syncing inside each row only ever saw a partial family.
    async function syncFamilies() {
      const byFamily = new Map<string, UploadOutcome[]>()
      for (const o of [...outcomes].sort((a, b) => a.rowIndex - b.rowIndex)) {
        const code = familyByRow.get(o.rowIndex)
        if (code) byFamily.set(code, [...(byFamily.get(code) ?? []), o])
      }
      for (const [code, rows] of byFamily) {
        setCurrentPhase(5)
        setPhaseMessage(`Linking colour family ${code} (${rows.length} new)…`)
        let familySync: UploadOutcome['familySync']
        try {
          const res = await fetch('/api/shopify/family-variants', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, includeIds: rows.map(o => o.shopifyId) }),
          })
          const body = await res.json()
          if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
          familySync = { code, members: body.members, updated: body.updated, error: body.errors?.length ? body.errors.join('; ') : undefined }
        } catch (e) {
          familySync = { code, members: 0, updated: 0, error: e instanceof Error ? e.message : String(e) }
        }
        for (const o of rows) {
          o.familySync = familySync
          if (familySync.error && o.status === 'success') o.status = 'partial'
        }
      }
    }

    try {
      const poolSize = Math.min(UPLOAD_CONCURRENCY, state.rows.length)
      await Promise.all(Array.from({ length: poolSize }, () => worker()))
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setUploading(false)
        if (outcomes.length > 0) {
          const partial = [...state.keptOutcomes, ...outcomes].sort((a, b) => a.rowIndex - b.rowIndex)
          dispatch({ type: 'SET_UPLOAD_RESULTS', results: partial })
        }
        return
      }
      setError(err instanceof Error ? err.message : String(err))
      setUploading(false)
      return
    }

    await syncFamilies()

    const merged = [...state.keptOutcomes, ...outcomes].sort((a, b) => a.rowIndex - b.rowIndex)
    dispatch({ type: 'SET_UPLOAD_RESULTS', results: merged })
    notifyDone(outcomes)
    setUploading(false)

    fetch('/api/sheets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcomes: merged, inputRows: state.rows, storeDomain: '' }),
    })
      .then(r => r.json())
      .then(logData => {
        dispatch({
          type: 'SET_SHEET_LOG',
          status: logData.skipped ? { kind: 'skipped', msg: logData.reason ?? 'Not configured' }
            : logData.error ? { kind: 'error', msg: logData.error }
            : { kind: 'ok', msg: `Logged ${logData.written} row(s)` },
        })
      })
      .catch(e => {
        dispatch({ type: 'SET_SHEET_LOG', status: { kind: 'error', msg: String(e) } })
      })
  }

  function notifyDone(outcomes: UploadOutcome[]) {
    if (!('Notification' in window)) return
    const s = outcomes.filter(o => o.status === 'success').length
    const e = outcomes.filter(o => o.status === 'error').length
    const msg = `${s} created, ${e} failed`
    if (Notification.permission === 'granted') {
      new Notification('Shopify upload complete', { body: msg, icon: '/favicon.ico' })
    } else if (Notification.permission === 'default') {
      Notification.requestPermission().then(perm => {
        if (perm === 'granted') new Notification('Shopify upload complete', { body: msg })
      })
    }
  }

  return (
    <Card icon={<PackageCheck className="w-5 h-5" aria-hidden="true" />} title="Publish to Shopify" subtitle="Creates draft products only after duplicate checks and confirmation.">

      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-primary)] bg-[var(--brand-tint)] px-3 py-2.5">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">{state.filename}</p>
          <p className="text-xs text-[var(--text-secondary)]">Validated and ready for duplicate checks</p>
        </div>
        <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">{total} products</span>
      </div>

      {!allOk && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          role="alert"
          className="flex items-start gap-3 text-sm rounded-xl border px-4 py-3 mb-6"
          style={{ background: 'var(--warning-bg)', borderColor: 'var(--warning-border)', color: 'var(--warning-text)' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <p>Fix all validation issues before uploading.</p>
        </motion.div>
      )}

      {allOk && !uploading && !showConfirm && (
        <>
          {!checkDone && (
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={runDuplicateCheck}
                loading={checking}
                disabled={checking}
              >
                {checking ? 'Checking for duplicates…' : 'Check for duplicates'}
              </Button>
              <Button variant="secondary" onClick={() => dispatch({ type: 'RESET' })} disabled={checking}>
                Choose another file
              </Button>
            </div>
          )}

          <AnimatePresence mode="wait">
            {checkDone && conflicts.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                role="alert"
                className="rounded-xl border p-4"
                style={{ borderColor: 'color-mix(in srgb, var(--error-mid) 35%, transparent)', background: 'var(--error-bg)' }}
              >
                <p className="text-sm font-semibold mb-2" style={{ color: 'var(--error-text)' }}>
                  Upload blocked. {conflicts.length} duplicate{conflicts.length > 1 ? 's' : ''} found
                </p>
                <p className="text-xs mb-3" style={{ color: 'var(--text-tertiary)' }}>These products already exist in Shopify:</p>
                <div className="space-y-1.5">
                  {conflicts.map((c, i) => (
                    <VariantRow key={i} title={c.title} conflictingSku={c.conflictingSku} reason={c.reason} />
                  ))}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => { setCheckDone(false); setConflicts([]) }}
                >
                  Re-check
                </Button>
              </motion.div>
            )}

            {checkDone && conflicts.length === 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="flex flex-col gap-3"
              >
                <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--success-text)' }}>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  No duplicates found. Safe to upload.
                </div>
                <Button
                  onClick={() => setShowConfirm(true)}
                  className="self-start"
                >
                  Upload {total} product{total !== 1 ? 's' : ''} to Shopify
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {/* Confirm dialog */}
      <Modal
        open={showConfirm}
        onClose={() => setShowConfirm(false)}
        title={
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--warning-mid)' }} aria-hidden="true" />
            Confirm upload
          </span>
        }
      >
        <p className="text-sm mb-3" style={{ color: 'var(--text-secondary)' }}>
          This will create{' '}
          <strong className="tabular-nums" style={{ color: 'var(--text-primary)' }}>{total} product{total !== 1 ? 's' : ''}</strong>{' '}
          as <strong style={{ color: 'var(--text-primary)' }}>drafts</strong> in Shopify. This cannot be undone automatically.
        </p>
        <div className="rounded-xl px-4 py-3 mb-4 space-y-1.5" style={{ background: 'var(--bg-muted)' }}>
          {state.rows.slice(0, 3).map((r, i) => (
            <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--text-tertiary)' }} aria-hidden="true">-</span> {r.product_name}
            </p>
          ))}
          {total > 3 && <p className="text-xs tabular-nums" style={{ color: 'var(--text-tertiary)' }}>… and {total - 3} more</p>}
        </div>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => setShowConfirm(false)}
          >
            Cancel
          </Button>
          <Button
            className="flex-1"
            onClick={runUpload}
          >
            Yes, upload now
          </Button>
        </div>
      </Modal>

      {/* Live progress */}
      <AnimatePresence>
        {uploading && (
          <PublishProgress
            currentProduct={currentProduct}
            phaseMessage={phaseMessage}
            doneRows={doneRows}
            total={total}
            pct={pct}
            currentPhase={currentPhase}
            phaseLabels={PHASE_LABELS}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            role="alert"
            className="mt-4 flex items-start gap-2.5 text-sm rounded-xl px-4 py-3"
            style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  )
}

async function uploadRowSSE(
  row: Record<string, string>,
  rowIndex: number,
  suggestedCategory: string,
  enrichedTags: string[],
  generatedSkuMap: Record<string, string>,
  templateSuffix: string,
  signal: AbortSignal,
  onProgress: (phase: number, message: string) => void,
): Promise<UploadOutcome> {
  const res = await fetch('/api/shopify/upload-row', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ row, rowIndex, suggestedCategory, enrichedTags, generatedSkuMap, templateSuffix }),
    signal,
  })

  const reader = res.body?.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let outcome: UploadOutcome | null = null

  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const parts = buf.split('\n\n')
    buf = parts.pop() ?? ''
    for (const part of parts) {
      const lines = part.split('\n')
      const eventLine = lines.find(l => l.startsWith('event:'))
      const dataLine  = lines.find(l => l.startsWith('data:'))
      if (!dataLine) continue
      const data = JSON.parse(dataLine.slice(5))
      if (eventLine?.includes('progress')) {
        onProgress(data.phase, data.message)
      } else if (eventLine?.includes('outcome')) {
        outcome = data
        onProgress(5, 'Done') // phase index past PHASE_LABELS' last → "Done"
      }
    }
  }

  return outcome ?? {
    rowIndex,
    productName: row.product_name ?? `Row ${rowIndex}`,
    status: 'error',
    productError: 'No response from server',
    metafields: [],
    channelsPublished: 0,
    channelsErrors: [],
    categoryErrors: [],
  }
}
