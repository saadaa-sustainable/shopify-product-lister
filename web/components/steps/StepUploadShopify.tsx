'use client'

import { useState, useRef } from 'react'
import { useWizard } from '@/context/wizard'
import type { UploadOutcome } from '@/context/wizard'
import { suggestTags } from '@/lib/enrichment'
import Card from '@/components/Card'

// Phase 5 is a virtual "done" phase — bar only hits 100% when outcome arrives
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
  const [batchSize, setBatchSize] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  const val = state.validation
  const allOk = val?.every(r => r.issues.length === 0) ?? false

  const total = state.rows.length
  // Phase 5 = outcome received = truly done → bar reaches 100% only then
  const pct = total
    ? Math.min(100, Math.round(((doneRows * TOTAL_PHASES + currentPhase) / (total * TOTAL_PHASES)) * 100))
    : 0

  async function runUpload() {
    setShowConfirm(false)
    setUploading(true)
    setDoneRows(0)
    setCurrentPhase(0)
    setPhaseMessage('')
    setError('')
    const outcomes: UploadOutcome[] = []
    abortRef.current = new AbortController()
    const limit = batchSize > 0 ? batchSize : state.rows.length

    for (let i = 0; i < Math.min(state.rows.length, limit); i++) {
      const row = state.rows[i]
      const name = row.product_name?.trim() || `Row ${i + 2}`
      setCurrentProduct(name)
      setCurrentPhase(0)

      // Enrich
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

      // Upload with live phase updates
      const outcome = await uploadRowSSE(
        row, i + 2, suggestedCategory, enrichedTags,
        abortRef.current.signal,
        (phase, message) => { setCurrentPhase(phase); setPhaseMessage(message) },
      )
      outcomes.push(outcome)
      setCurrentPhase(4)
      setDoneRows(i + 1)
    }

    // Merge with any kept outcomes from a previous retry run, sort by row index
    const merged = [...state.keptOutcomes, ...outcomes].sort((a, b) => a.rowIndex - b.rowIndex)

    // Show results + confetti immediately — don't wait for Sheets
    dispatch({ type: 'SET_UPLOAD_RESULTS', results: merged })
    fireConfetti()
    notifyDone(outcomes)
    setUploading(false)

    // Log to Google Sheets truly in background (fire-and-forget)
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
        <div className="flex items-start gap-3 text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-5">
          <span className="flex-shrink-0 mt-0.5">⚠️</span>
          <p>Fix all validation issues in Step 2 before uploading.</p>
        </div>
      )}

      {allOk && !uploading && !showConfirm && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <button
            onClick={() => setShowConfirm(true)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-white text-sm font-semibold transition-all active:scale-95"
            style={{ background: 'var(--accent)', boxShadow: '0 2px 12px rgba(99,102,241,0.4)' }}
          >
            🚀 Upload {batchSize > 0 && batchSize < total ? `first ${batchSize}` : total} product{(batchSize > 0 && batchSize < total ? batchSize : total) !== 1 ? 's' : ''} to Shopify
          </button>
          <div className="flex items-center gap-2">
            <label className="text-xs whitespace-nowrap" style={{ color: 'var(--text3)' }}>Batch limit:</label>
            <input
              type="number"
              min={0}
              max={total}
              value={batchSize || ''}
              onChange={e => setBatchSize(Math.max(0, parseInt(e.target.value) || 0))}
              placeholder={`All ${total}`}
              className="w-20 text-sm px-2 py-1.5 rounded-lg border text-center"
              style={{ background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text)' }}
            />
          </div>
        </div>
      )}

      {/* Confirm dialog */}
      {showConfirm && (
        <div className="rounded-2xl border p-5" style={{ borderColor: 'rgba(251,191,36,0.3)', background: 'rgba(251,191,36,0.05)' }}>
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xl">⚠️</span>
            <p className="font-bold text-base" style={{ color: 'var(--text)' }}>Confirm upload</p>
          </div>
          <p className="text-sm mb-3" style={{ color: 'var(--text2)' }}>
            This will create{' '}
            <strong style={{ color: 'var(--text)' }}>{total} product{total !== 1 ? 's' : ''}</strong>{' '}
            as <strong style={{ color: 'var(--text)' }}>drafts</strong> in Shopify. This cannot be undone automatically.
          </p>
          <div className="rounded-xl px-4 py-3 mb-4 space-y-1.5" style={{ background: 'var(--surface2)' }}>
            {state.rows.slice(0, 3).map((r, i) => (
              <p key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text2)' }}>
                <span style={{ color: 'var(--text3)' }}>·</span> {r.product_name}
              </p>
            ))}
            {total > 3 && <p className="text-xs" style={{ color: 'var(--text3)' }}>… and {total - 3} more</p>}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setShowConfirm(false)}
              className="flex-1 py-2.5 rounded-xl border text-sm font-medium transition hover:opacity-80"
              style={{ borderColor: 'var(--border2)', color: 'var(--text2)', background: 'var(--surface2)' }}
            >
              Cancel
            </button>
            <button
              onClick={runUpload}
              className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition hover:opacity-90"
              style={{ background: 'var(--accent)', boxShadow: '0 2px 12px rgba(99,102,241,0.4)' }}
            >
              Yes, upload now
            </button>
          </div>
        </div>
      )}

      {/* Live progress */}
      {uploading && (
        <div className="mt-4 rounded-xl border p-4 space-y-3" style={{ background: 'var(--surface2)', borderColor: 'var(--border)' }}>
          {/* Row counter + percentage */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {currentProduct}
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text3)' }}>
                {phaseMessage || 'Starting…'} &nbsp;·&nbsp; Row {doneRows + 1} of {total}
              </p>
            </div>
            <p className="text-lg font-bold tabular-nums" style={{ color: 'var(--accent)' }}>{pct}%</p>
          </div>

          {/* Progress bar */}
          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--surface3)' }}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%`, background: 'linear-gradient(90deg, var(--accent), #818cf8)' }}
            />
          </div>

          {/* Phase pip indicators */}
          <div className="flex items-center gap-2">
            {PHASE_LABELS.slice(1, 5).map((label, i) => {
              const phaseN = i + 1
              const active = phaseN === currentPhase
              const done   = phaseN < currentPhase
              return (
                <div key={phaseN} className="flex items-center gap-1.5 flex-1 min-w-0">
                  <div
                    className="w-2 h-2 rounded-full flex-shrink-0 transition-all duration-300"
                    style={{
                      background: active ? 'var(--accent)' : done ? '#10b981' : 'var(--border2)',
                      boxShadow: active ? '0 0 6px rgba(99,102,241,0.6)' : 'none',
                    }}
                  />
                  <span className="text-xs truncate" style={{ color: active ? 'var(--text2)' : 'var(--text3)' }}>
                    {label.replace('…', '')}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2 text-sm text-red-500 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <span>⚠️</span> <span>{error}</span>
        </div>
      )}
    </Card>
  )
}

async function uploadRowSSE(
  row: Record<string, string>,
  rowIndex: number,
  suggestedCategory: string,
  enrichedTags: string[],
  signal: AbortSignal,
  onProgress: (phase: number, message: string) => void,
): Promise<UploadOutcome> {
  const res = await fetch('/api/shopify/upload-row', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ row, rowIndex, suggestedCategory, enrichedTags }),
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
        onProgress(TOTAL_PHASES, 'Done') // snap bar to 100%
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
