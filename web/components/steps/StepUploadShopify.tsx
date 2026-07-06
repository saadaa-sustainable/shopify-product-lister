'use client'

import { useState, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import { useBrand } from '@/context/brand'
import { suggestTags } from '@/lib/enrichment'
import Card from '@/components/ui/Card'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import ProgressOverlay from '@/components/ui/ProgressOverlay'
import type { ProgressItem } from '@/components/ui/ProgressOverlay'
import { IconRocket, IconAlert, IconCheck, IconSearch, IconLoader, IconRefresh } from '@/components/ui/icons'
import { parseSkuMap } from '@/lib/product-payload'
import { motion, AnimatePresence } from 'framer-motion'
import { spring, fadeUp } from '@/lib/motion'

const PHASE_LABELS = ['', 'Creating product…', 'Setting metafields…', 'Setting category…', 'Publishing to channels…', 'Done']
const TOTAL_PHASES = 5

export default function StepUploadShopify() {
  const { state, dispatch } = useWizard()
  const brand = useBrand()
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
  const [progressItems, setProgressItems] = useState<ProgressItem[]>([])
  const [startedAt, setStartedAt] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  const val = state.validation
  const allOk = val?.every(r => r.issues.length === 0) ?? false

  const total = state.rows.length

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
    setProgressItems([])
    setStartedAt(Date.now())
    const outcomes: UploadOutcome[] = []
    abortRef.current = new AbortController()

    try {
      for (let i = 0; i < state.rows.length; i++) {
        const row = state.rows[i]
        const name = row.product_name?.trim() || `Row ${i + 2}`
        setCurrentProduct(name)
        setCurrentPhase(0)
        setProgressItems(prev => [...prev, { label: name, status: 'active' }])

        let suggestedCategory = ''
        let enrichedTags: string[] = []
        try {
          const enrichRes = await fetch('/api/enrich', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: row.product_name }),
            signal: abortRef.current.signal,
          })
          const enriched = await enrichRes.json()
          suggestedCategory = enriched.category ?? ''
          enrichedTags = suggestTags(row.product_name ?? '', row.tags ?? '', enriched)
        } catch {
          enrichedTags = suggestTags(row.product_name ?? '', row.tags ?? '')
        }

        const outcome = await uploadRowSSE(
          row, i + 2, suggestedCategory, enrichedTags,
          state.generatedSkus[i] ?? {},
          abortRef.current.signal,
          (phase, message) => { setCurrentPhase(phase); setPhaseMessage(message) },
        )
        outcomes.push(outcome)
        setProgressItems(prev => prev.map((p, idx) =>
          idx === prev.length - 1
            ? { label: name, status: outcome.status === 'error' ? 'error' : 'done' }
            : p
        ))
        setCurrentPhase(4)
        setDoneRows(i + 1)
      }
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
    fireConfetti()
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

  function fireConfetti() {
    import('canvas-confetti').then(({ default: confetti }) => {
      const end = Date.now() + 900
      ;(function frame() {
        confetti({ particleCount: 4, angle: 60, spread: 55, startVelocity: 45, scalar: 0.75, origin: { x: 0.02, y: 0.9 } })
        confetti({ particleCount: 4, angle: 120, spread: 55, startVelocity: 45, scalar: 0.75, origin: { x: 0.98, y: 0.9 } })
        if (Date.now() < end) requestAnimationFrame(frame)
      })()
    }).catch(() => {})
  }

  function notifyDone(outcomes: UploadOutcome[]) {
    if (!('Notification' in window)) return
    const s = outcomes.filter(o => o.status === 'success').length
    const e = outcomes.filter(o => o.status === 'error').length
    const msg = `${s} created · ${e} failed`
    if (Notification.permission === 'granted') {
      new Notification('Shopify upload complete', { body: msg, icon: '/favicon.ico' })
    } else if (Notification.permission === 'default') {
      Notification.requestPermission().then(perm => {
        if (perm === 'granted') new Notification('Shopify upload complete', { body: msg })
      })
    }
  }

  const plural = total !== 1 ? 's' : ''

  return (
    <Card icon={<IconRocket size={18} />} title="Step 3 · Publish to Shopify" subtitle="Creates products via REST + GraphQL. Confirmation required.">

      {!allOk && (
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          className="flex items-start gap-3 text-sm rounded-xl border px-4 py-3 mb-5"
          style={{ background: 'var(--warning-bg)', borderColor: 'var(--warning-border)', color: 'var(--warning-text)' }}
        >
          <span className="flex-shrink-0 mt-0.5"><IconAlert size={16} /></span>
          <p>Fix all validation issues in Step 2 before uploading.</p>
        </motion.div>
      )}

      {allOk && !uploading && (
        <>
          {!checkDone && (
            <motion.button
              onClick={runDuplicateCheck}
              disabled={checking}
              whileHover={checking ? undefined : { y: -2 }}
              whileTap={checking ? undefined : { scale: 0.97 }}
              transition={spring}
              className="btn-primary inline-flex items-center gap-2"
            >
              {checking ? (
                <>
                  <span className="spin inline-flex"><IconLoader size={16} /></span>
                  Checking for duplicates…
                </>
              ) : (
                <>
                  <IconSearch size={16} />
                  Check for duplicates
                </>
              )}
            </motion.button>
          )}

          <AnimatePresence mode="wait">
            {checkDone && conflicts.length > 0 && (
              <motion.div
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, y: -10 }}
                className="rounded-xl border p-4"
                style={{ borderColor: 'var(--error-mid)', background: 'var(--error-bg)' }}
              >
                <p className="microlabel mb-1" style={{ color: 'var(--error-text)' }}>Upload blocked</p>
                <p className="text-sm font-semibold mb-2" style={{ color: 'var(--error-text)' }}>
                  <span className="mono-num">{conflicts.length}</span> duplicate{conflicts.length > 1 ? 's' : ''} found
                </p>
                <p className="text-xs mb-3" style={{ color: 'var(--text-tertiary)' }}>These products already exist in Shopify:</p>
                <div className="space-y-1.5">
                  {conflicts.map((c, i) => (
                    <div key={i} className="text-xs flex items-center gap-2 flex-wrap" style={{ color: 'var(--text-secondary)' }}>
                      <span className="flex-shrink-0" style={{ color: 'var(--error-text)' }}>·</span>
                      <span className="font-medium">{c.title}</span>
                      {c.reason === 'sku_and_title' && c.conflictingSku ? (
                        <>
                          <span style={{ color: 'var(--text-tertiary)' }}>·</span>
                          <span className="mono-num" style={{ color: 'var(--text-tertiary)' }}>{c.conflictingSku}</span>
                        </>
                      ) : (
                        <span className="tag tag-error">title match</span>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => { setCheckDone(false); setConflicts([]) }}
                  className="btn-secondary mt-3 text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
                >
                  <IconRefresh size={12} />
                  Re-check
                </button>
              </motion.div>
            )}

            {checkDone && conflicts.length === 0 && (
              <motion.div
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, y: -10 }}
                className="flex flex-col gap-3"
              >
                <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--success-text)' }}>
                  <IconCheck size={16} />
                  No duplicates found — safe to upload.
                </div>
                <motion.button
                  onClick={() => setShowConfirm(true)}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  transition={spring}
                  className="btn-primary self-start inline-flex items-center gap-2"
                >
                  <IconRocket size={16} />
                  Upload <span className="mono-num">{total}</span> product{plural} to Shopify
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {/* Confirmation gate (spec §7.1) */}
      <ConfirmDialog
        open={showConfirm}
        title={`Publish ${total} product${plural} to Shopify?`}
        message={`This writes to the LIVE ${brand.label} store. Products are created as drafts — this cannot be undone automatically.`}
        details={[
          `${total} product${plural} (as drafts)`,
          `Store: ${brand.storeDomain}`,
          ...state.rows.slice(0, 3).map(r => r.product_name?.trim() || 'Untitled'),
          ...(total > 3 ? [`… and ${total - 3} more`] : []),
        ]}
        confirmLabel={`Publish ${total} product${plural}`}
        danger={false}
        onConfirm={runUpload}
        onCancel={() => setShowConfirm(false)}
      />

      {/* Live progress (spec §7.2) */}
      <ProgressOverlay
        open={uploading}
        title="Publishing to Shopify"
        current={doneRows}
        total={total}
        phase={`${phaseMessage || PHASE_LABELS[currentPhase] || 'Starting…'}${currentProduct ? ` · ${currentProduct}` : ''}`}
        items={progressItems}
        startedAt={startedAt || undefined}
        onCancel={() => abortRef.current?.abort()}
      />

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="tag-error mt-4 flex items-start gap-2.5 text-sm rounded-xl px-4 py-3"
          >
            <span className="mt-0.5 flex-shrink-0"><IconAlert size={16} /></span>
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
  signal: AbortSignal,
  onProgress: (phase: number, message: string) => void,
): Promise<UploadOutcome> {
  const res = await fetch('/api/shopify/upload-row', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ row, rowIndex, suggestedCategory, enrichedTags, generatedSkuMap }),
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
        onProgress(TOTAL_PHASES, 'Done')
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
