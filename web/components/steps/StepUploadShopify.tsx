'use client'

import { useState, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import { suggestTags } from '@/lib/enrichment'
import Card from '@/components/ui/Card'
import { parseSkuMap } from '@/lib/product-payload'
import { motion, AnimatePresence } from 'framer-motion'

const PHASE_LABELS = ['', 'Creating product…', 'Setting metafields…', 'Setting category…', 'Publishing to channels…', 'Done']
const TOTAL_PHASES = 5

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

  const val = state.validation
  const allOk = val?.every(r => r.issues.length === 0) ?? false

  const total = state.rows.length
  const pct = total
    ? Math.min(100, Math.round(((doneRows * TOTAL_PHASES + currentPhase) / (total * TOTAL_PHASES)) * 100))
    : 0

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
    abortRef.current = new AbortController()

    try {
      for (let i = 0; i < state.rows.length; i++) {
        const row = state.rows[i]
        const name = row.product_name?.trim() || `Row ${i + 2}`
        setCurrentProduct(name)
        setCurrentPhase(0)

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

  return (
    <Card icon="🚀" title="Step 3 · Publish to Shopify" subtitle="Creates products via REST + GraphQL. Confirmation required.">

      {!allOk && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-start gap-3 text-sm rounded-xl px-4 py-3 mb-5"
          style={{ background: 'var(--warning-bg)', borderColor: 'var(--warning-border)', color: 'var(--warning-text)' }}
        >
          <span className="flex-shrink-0 mt-0.5">⚠️</span>
          <p>Fix all validation issues in Step 2 before uploading.</p>
        </motion.div>
      )}

      {allOk && !uploading && !showConfirm && (
        <>
          {!checkDone && (
            <motion.button
              onClick={runDuplicateCheck}
              disabled={checking}
              whileHover={{ scale: checking ? 1 : 1.02 }}
              whileTap={{ scale: checking ? 1 : 0.98 }}
              className="btn-primary inline-flex items-center gap-2"
            >
              {checking ? (
                <>
                  <svg className="spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
                    <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                  </svg>
                  Checking for duplicates…
                </>
              ) : 'Check for duplicates'}
            </motion.button>
          )}

          <AnimatePresence mode="wait">
            {checkDone && conflicts.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="rounded-xl border p-4"
                style={{ borderColor: 'rgba(192, 57, 43, 0.3)', background: 'var(--error-bg)' }}
              >
                <p className="text-sm font-semibold mb-2" style={{ color: 'var(--error-text)' }}>
                  Upload blocked — {conflicts.length} duplicate{conflicts.length > 1 ? 's' : ''} found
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
                          <span className="font-mono" style={{ color: 'var(--text-tertiary)' }}>{c.conflictingSku}</span>
                        </>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded" style={{ background: 'rgba(192, 57, 43, 0.1)', color: 'var(--error-text)' }}>title match</span>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => { setCheckDone(false); setConflicts([]) }}
                  className="btn-secondary mt-3 text-xs px-3 py-1.5"
                >
                  Re-check
                </button>
              </motion.div>
            )}

            {checkDone && conflicts.length === 0 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="flex flex-col gap-3"
              >
                <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--success-text)' }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                    <path d="M20 6L9 17l-5-5"/>
                  </svg>
                  No duplicates found — safe to upload.
                </div>
                <motion.button
                  onClick={() => setShowConfirm(true)}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="btn-primary self-start"
                >
                  Upload {total} product{total !== 1 ? 's' : ''} to Shopify
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {/* Confirm dialog */}
      <AnimatePresence>
        {showConfirm && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="glass-card p-5"
            style={{ borderColor: 'var(--warning-border)' }}
          >
            <div className="flex items-center gap-2 mb-3">
              <svg viewBox="0 0 24 24" fill="none" stroke="var(--warning-mid)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 flex-shrink-0">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
              <p className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>Confirm upload</p>
            </div>
            <p className="text-sm mb-3" style={{ color: 'var(--text-secondary)' }}>
              This will create{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{total} product{total !== 1 ? 's' : ''}</strong>{' '}
              as <strong style={{ color: 'var(--text-primary)' }}>drafts</strong> in Shopify. This cannot be undone automatically.
            </p>
            <div className="rounded-xl px-4 py-3 mb-4 space-y-1.5" style={{ background: 'var(--bg-muted)' }}>
              {state.rows.slice(0, 3).map((r, i) => (
                <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                  <span style={{ color: 'var(--text-tertiary)' }}>·</span> {r.product_name}
                </p>
              ))}
              {total > 3 && <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>… and {total - 3} more</p>}
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowConfirm(false)}
                className="btn-secondary flex-1 py-2.5"
              >
                Cancel
              </button>
              <motion.button
                onClick={runUpload}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="btn-primary flex-1 py-2.5"
              >
                Yes, upload now
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live progress */}
      <AnimatePresence>
        {uploading && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="mt-4 rounded-xl border p-4 space-y-3"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-primary)' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {currentProduct}
                </p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                  {phaseMessage || 'Starting…'} &nbsp;·&nbsp; Row {doneRows + 1} of {total}
                </p>
              </div>
              <p className="text-lg font-bold tabular-nums" style={{ color: 'var(--accent-yellow)' }}>{pct}%</p>
            </div>

            <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-mid)' }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.3 }}
                className="h-full rounded-full"
                style={{ background: 'linear-gradient(90deg, var(--accent-yellow), var(--accent-sand))' }}
              />
            </div>

            <div className="flex items-center gap-2">
              {PHASE_LABELS.slice(1, 5).map((label, i) => {
                const phaseN = i + 1
                const active = phaseN === currentPhase
                const done   = phaseN < currentPhase
                return (
                  <div key={phaseN} className="flex items-center gap-1.5 flex-1 min-w-0">
                    <motion.div
                      animate={{ scale: active ? 1.2 : 1 }}
                      className="w-2 h-2 rounded-full flex-shrink-0 transition-colors duration-300"
                      style={{
                        background: active ? 'var(--accent-yellow)' : done ? 'var(--success-alt)' : 'var(--border-mid)',
                        boxShadow: active ? '0 0 6px rgba(240, 198, 30, 0.6)' : 'none',
                      }}
                    />
                    <span className="text-xs truncate" style={{ color: active ? 'var(--text-secondary)' : 'var(--text-tertiary)' }}>
                      {label.replace('…', '')}
                    </span>
                  </div>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mt-4 flex items-start gap-2.5 text-sm rounded-xl px-4 py-3"
            style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 mt-0.5 flex-shrink-0">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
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
