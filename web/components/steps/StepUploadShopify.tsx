'use client'

import { useEffect, useState, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import { suggestTags } from '@/lib/enrichment'
import { familyCodeFromTags, type FamilySyncResult } from '@/lib/family-variants'
import type { UploadRun, UploadRunProduct } from '@/lib/upload-history'
import { loadTaxonomyIndex, type TaxonomyIndex } from '@/lib/taxonomy-index'
import Card from '@/components/ui/Card'
import { Button } from '@/components/ui'
import { Modal } from '@/components/ui/Modal'
import PublishProgress from './PublishProgress'
import VariantRow from './VariantRow'
import { parseSkuMap, DEFAULT_TEMPLATE_SUFFIX } from '@/lib/product-payload'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Link2, Loader2, PackageCheck } from 'lucide-react'

/**
 * One colour family created by the batch: the products it just made (sheet
 * order) plus, once previewed, the exact list Shopify will carry.
 */
interface FamilyPlan {
  code: string
  newIds: string[]
  status: 'loading' | 'ready' | 'running' | 'done' | 'error'
  preview?: FamilySyncResult
  result?: FamilySyncResult
  error?: string
}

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
  // One id per batch, so the family step can rewrite the same history entry later.
  const runIdRef = useRef<string>('')
  const [conflicts, setConflicts] = useState<Array<{ title: string; conflictingSku: string; reason: 'sku_and_title' | 'title_only' }>>([])
  // Advisory notes from past uploads — a repeated file or a product name seen before.
  const [historyWarnings, setHistoryWarnings] = useState<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  // Held in a ref so the upload workers read it without re-creating runUpload.
  const taxonomyRef = useRef<TaxonomyIndex | undefined>(undefined)
  // Colour-family step after the batch: preview popup → Apply (no skip).
  const [familyPlans, setFamilyPlans] = useState<FamilyPlan[] | null>(null)
  const [familyApplying, setFamilyApplying] = useState(false)
  const batchOutcomesRef = useRef<UploadOutcome[]>([])
  // rowIndex → family code, kept so the history entry can be rewritten after the family step.
  const familyByRowRef = useRef<Map<number, string>>(new Map())

  useEffect(() => {
    let cancelled = false
    loadTaxonomyIndex().then(idx => { if (!cancelled && idx) taxonomyRef.current = idx })
    return () => { cancelled = true }
  }, [])

  const val = state.validation
  const allOk = val?.every(r => r.issues.length === 0) ?? false

  const total = state.rows.length
  const pct = total ? Math.min(100, Math.round((doneRows / total) * 100)) : 0

  // Rows the duplicate check flagged, by sheet order. The checker echoes the title it was given
  // (row.product_name trimmed), so a case-insensitive title match maps a conflict back to its row.
  const duplicateRowIdxs = (() => {
    if (!conflicts.length) return [] as number[]
    const flagged = new Set(conflicts.map(c => c.title.trim().toLowerCase()))
    return state.rows
      .map((row, i) => (flagged.has((row.product_name ?? '').trim().toLowerCase()) ? i : -1))
      .filter(i => i >= 0)
  })()
  const remainingAfterSkip = total - duplicateRowIdxs.length

  /** Drops the duplicate rows from the batch and goes straight to the upload confirmation for the rest. */
  function skipDuplicatesAndUpload() {
    dispatch({ type: 'REMOVE_ROWS', rowIdxs: duplicateRowIdxs })
    setConflicts([])
    setCheckDone(true)
    setShowConfirm(true)
  }

  async function runDuplicateCheck() {
    setChecking(true)
    setConflicts([])
    setHistoryWarnings([])
    try {
      // Shopify only knows what exists now. Past uploads catch the other mistake — the same
      // sheet being run twice — including rows whose products have since been deleted.
      void (async () => {
        try {
          const r = await fetch('/api/shopify/upload-history', { cache: 'no-store' })
          if (!r.ok) return
          const { history } = await r.json() as { history: UploadRun[] }
          const warnings: string[] = []
          const sameFile = state.filename
            ? history.find(h => h.filename === state.filename && Date.now() - new Date(h.ts).getTime() < 7 * 864e5)
            : undefined
          if (sameFile) {
            warnings.push(`"${state.filename}" was already uploaded on ${new Date(sameFile.ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })} by ${sameFile.user || 'someone'} — ${sameFile.created} product(s) created.`)
          }
          const seen = new Map<string, UploadRun>()
          for (const h of history) for (const p of h.products) {
            const t = p.title.trim().toLowerCase()
            if (t && !seen.has(t)) seen.set(t, h)
          }
          const repeats = state.rows
            .map(row => row.product_name?.trim() ?? '')
            .filter(Boolean)
            .filter(t => seen.has(t.toLowerCase()))
          if (repeats.length) {
            warnings.push(`${repeats.length} row(s) share a name with an earlier upload: ${repeats.slice(0, 4).join(', ')}${repeats.length > 4 ? '…' : ''}`)
          }
          setHistoryWarnings(warnings)
        } catch { /* advisory only */ }
      })()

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


  /** Stores the finished batch in the shop-level upload history. Fire-and-forget: a history
   *  write must never fail an upload that already created products. */
  function recordRun(outcomes: UploadOutcome[], familyByRow: Map<number, string>, plans: FamilyPlan[] | null) {
    if (!outcomes.length) return
    const products: UploadRunProduct[] = outcomes.map(o => {
      const issues = [
        ...(o.productError ? [o.productError] : []),
        ...o.metafields.filter(m => m.status === 'error').map(m => `${m.namespace}.${m.key}: ${m.detail}`),
        ...o.channelsErrors,
        ...o.categoryErrors,
      ]
      return {
        id: o.shopifyId ? `gid://shopify/Product/${o.shopifyId}` : '',
        title: o.productName,
        handle: o.handle ?? '',
        row: o.rowIndex,
        status: o.status,
        family: familyByRow.get(o.rowIndex),
        metafieldsOk: o.metafields.filter(m => m.status === 'ok').length,
        metafieldsTotal: o.metafields.length,
        channels: o.channelsPublished,
        category: o.categorySet,
        ...(issues.length ? { issues: issues.slice(0, 8) } : {}),
      }
    })
    const run: UploadRun = {
      id: runIdRef.current,
      ts: new Date().toISOString(),
      user: '',
      filename: state.filename,
      rows: outcomes.length,
      created: outcomes.filter(o => o.status === 'success').length,
      partial: outcomes.filter(o => o.status === 'partial').length,
      failed: outcomes.filter(o => o.status === 'error').length,
      products,
      failedRows: outcomes
        .filter(o => o.status === 'error' || o.status === 'partial')
        .map(o => ({ row: o.rowIndex, data: state.rows[o.rowIndex - 2] }))
        .filter(r => !!r.data),
      families: (plans ?? []).map(p => ({
        code: p.code,
        members: p.result?.members ?? p.preview?.members ?? p.newIds.length,
        updated: p.result?.updated ?? 0,
        error: p.error,
      })),
    }
    void fetch('/api/shopify/upload-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'record', run }),
    }).catch(() => {})
  }

  async function runUpload() {
    runIdRef.current = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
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

    // After the batch: group the created products by colour family, in sheet
    // order. The family list can only be written once every product exists in
    // Shopify — rows upload concurrently and the tag search lags creation — so
    // this happens here, behind a preview popup, never inside a row.
    function buildFamilyPlans(): FamilyPlan[] {
      const byFamily = new Map<string, string[]>()
      for (const o of [...outcomes].sort((a, b) => a.rowIndex - b.rowIndex)) {
        const code = familyByRow.get(o.rowIndex)
        if (code && o.shopifyId) byFamily.set(code, [...(byFamily.get(code) ?? []), o.shopifyId])
      }
      return [...byFamily].map(([code, newIds]) => ({ code, newIds, status: 'loading' as const }))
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

    const merged = [...state.keptOutcomes, ...outcomes].sort((a, b) => a.rowIndex - b.rowIndex)
    dispatch({ type: 'SET_UPLOAD_RESULTS', results: merged })
    notifyDone(outcomes)
    setUploading(false)

    const plans = buildFamilyPlans()
    familyByRowRef.current = familyByRow
    recordRun(outcomes, familyByRow, plans.length ? plans : null)
    if (plans.length > 0) {
      batchOutcomesRef.current = outcomes
      setFamilyPlans(plans)
      void previewFamilies(plans)
    }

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

  async function callFamilySync(plan: FamilyPlan, dryRun: boolean): Promise<FamilySyncResult> {
    const res = await fetch('/api/shopify/family-variants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: plan.code, includeIds: plan.newIds, dryRun }),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
    return body as FamilySyncResult
  }

  const patchPlan = (code: string, patch: Partial<FamilyPlan>) =>
    setFamilyPlans(prev => prev?.map(p => (p.code === code ? { ...p, ...patch } : p)) ?? prev)

  /** Dry run per family — the exact list (existing siblings + new, in order) shown before writing. */
  async function previewFamilies(plans: FamilyPlan[]) {
    for (const plan of plans) {
      try {
        const preview = await callFamilySync(plan, true)
        patchPlan(plan.code, { status: 'ready', preview, error: preview.errors[0] })
      } catch (e) {
        patchPlan(plan.code, { status: 'ready', error: e instanceof Error ? e.message : String(e) })
      }
    }
  }

  /** Writes every family in turn, then folds the results into the row outcomes. */
  async function applyFamilies() {
    if (!familyPlans || familyApplying) return
    setFamilyApplying(true)
    const results = new Map<string, UploadOutcome['familySync']>()
    for (const plan of familyPlans) {
      if (plan.status === 'done') continue
      patchPlan(plan.code, { status: 'running', error: undefined })
      try {
        const result = await callFamilySync(plan, false)
        const error = result.errors.length ? result.errors.join('; ') : undefined
        patchPlan(plan.code, { status: error ? 'error' : 'done', result, error })
        results.set(plan.code, { code: plan.code, members: result.members, updated: result.updated, error })
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e)
        patchPlan(plan.code, { status: 'error', error })
        results.set(plan.code, { code: plan.code, members: 0, updated: 0, error })
      }
    }
    for (const o of batchOutcomesRef.current) {
      const plan = familyPlans.find(p => o.shopifyId && p.newIds.includes(o.shopifyId))
      const r = plan && results.get(plan.code)
      if (!r) continue
      o.familySync = r
      if (r.error && o.status === 'success') o.status = 'partial'
    }
    const merged = [...state.keptOutcomes, ...batchOutcomesRef.current].sort((a, b) => a.rowIndex - b.rowIndex)
    dispatch({ type: 'SET_UPLOAD_RESULTS', results: merged })
    recordRun(batchOutcomesRef.current, familyByRowRef.current, familyPlans)
    setFamilyApplying(false)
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

          {/* Advisory, never blocking: the same file or product name has come through before. */}
          {checkDone && historyWarnings.length > 0 && (
            <div className="rounded-xl border p-3.5" style={{ borderColor: 'color-mix(in srgb, var(--warning-mid) 45%, transparent)', background: 'var(--warning-bg)' }}>
              <p className="text-sm font-semibold mb-1" style={{ color: 'var(--warning-text)' }}>Seen before</p>
              <ul className="list-disc list-inside space-y-0.5 text-xs" style={{ color: 'var(--warning-text)' }}>
                {historyWarnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
              <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Upload history only — carry on if this is deliberate.</p>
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
                  {conflicts.length} duplicate{conflicts.length > 1 ? 's' : ''} found
                </p>
                <p className="text-xs mb-3" style={{ color: 'var(--text-tertiary)' }}>
                  {remainingAfterSkip > 0
                    ? 'These products already exist in Shopify. Skip them and the rest of the sheet uploads as normal:'
                    : 'Every product in this sheet already exists in Shopify:'}
                </p>
                <div className="space-y-1.5">
                  {conflicts.map((c, i) => (
                    <VariantRow key={i} title={c.title} conflictingSku={c.conflictingSku} reason={c.reason} />
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {remainingAfterSkip > 0 && (
                    <Button size="sm" onClick={skipDuplicatesAndUpload}>
                      Skip {duplicateRowIdxs.length} duplicate{duplicateRowIdxs.length > 1 ? 's' : ''} and upload the other {remainingAfterSkip}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => { setCheckDone(false); setConflicts([]) }}
                  >
                    Re-check
                  </Button>
                  {remainingAfterSkip === 0 && (
                    <Button variant="secondary" size="sm" onClick={() => dispatch({ type: 'RESET' })}>
                      Choose another file
                    </Button>
                  )}
                </div>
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

      {/* Colour families — preview, then Apply. No skip: the picker must match on every product. */}
      <Modal
        open={familyPlans !== null}
        onClose={() => { if (familyPlans?.every(p => p.status === 'done')) setFamilyPlans(null) }}
        width={680}
        title={
          <span className="flex items-center gap-2">
            <Link2 className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--text-link)' }} aria-hidden="true" />
            Colour families → product variants
          </span>
        }
      >
        <p className="text-sm mb-3" style={{ color: 'var(--text-secondary)' }}>
          Every product below receives the same ordered list in{' '}
          <code className="font-mono text-xs" style={{ color: 'var(--text-primary)' }}>custom.product_variants</code>, so the
          storefront colour picker shows the whole family, in this sequence, on each of them. Live products already
          carrying the family tag are included; archived ones are left out. Each code also gets its own view on the
          Shopify Products page (<em>Tag is CODE</em>) if it doesn&apos;t have one yet.
        </p>
        <div className="max-h-[48vh] space-y-3 overflow-y-auto pr-1">
          {(familyPlans ?? []).map(p => {
            const items = (p.result ?? p.preview)?.items ?? []
            return (
              <div key={p.code} className="rounded-xl border px-4 py-3" style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-mono text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{p.code}</span>
                  <span className="text-xs tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                    {items.length ? `${items.length} products` : ''}{p.newIds.length ? ` · ${p.newIds.length} new` : ''}
                  </span>
                  <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold" style={{ color: p.status === 'error' ? 'var(--error-text)' : p.status === 'done' ? 'var(--success-text)' : 'var(--text-tertiary)' }}>
                    {(p.status === 'loading' || p.status === 'running') && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    {p.status === 'done' && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    {p.status === 'error' && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                    {p.status === 'loading' ? 'Reading family…' : p.status === 'running' ? 'Writing…' : p.status === 'done' ? `Written to ${p.result?.updated ?? 0}` : p.status === 'error' ? 'Failed' : 'Ready'}
                  </span>
                </div>
                {items.length > 0 && (
                  <ol className="space-y-1">
                    {items.map((it, i) => (
                      <li key={it.id} className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        <span className="w-5 shrink-0 text-right tabular-nums" style={{ color: 'var(--text-tertiary)' }}>{i + 1}.</span>
                        <span className="min-w-0 truncate" style={{ color: 'var(--text-primary)' }}>{it.title}</span>
                        {p.newIds.includes(it.id) && (
                          <span className="rounded-full px-1.5 py-px text-[10px] font-bold" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>new</span>
                        )}
                        {it.status === 'DRAFT' && <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>draft</span>}
                      </li>
                    ))}
                  </ol>
                )}
                {(() => {
                  const view = (p.result ?? p.preview)?.view
                  if (!view) return null
                  const text = view.error
                    ? `Products view "${view.name}": ${view.error}`
                    : view.created ? `Products view "${view.name}" created`
                    : view.existed ? `Products view "${view.name}" exists`
                    : `Products view "${view.name}" will be created`
                  return (
                    <p className="mt-2 text-xs" style={{ color: view.error ? 'var(--error-text)' : view.created ? 'var(--success-text)' : 'var(--text-tertiary)' }}>
                      {text}
                    </p>
                  )
                })()}
                {p.error && <p className="mt-2 text-xs" style={{ color: 'var(--error-text)' }}>{p.error}</p>}
              </div>
            )
          })}
        </div>
        <div className="mt-4 flex gap-3">
          {familyPlans?.every(p => p.status === 'done') ? (
            <Button className="flex-1" onClick={() => setFamilyPlans(null)}>Done</Button>
          ) : (
            <Button
              className="flex-1"
              onClick={applyFamilies}
              loading={familyApplying}
              disabled={familyApplying || (familyPlans ?? []).some(p => p.status === 'loading')}
            >
              {familyPlans?.some(p => p.status === 'error') ? 'Retry failed families' : 'Apply to Shopify'}
            </Button>
          )}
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
