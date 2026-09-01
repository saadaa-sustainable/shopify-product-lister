'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, Boxes, Check, Loader2, Plus, RotateCcw, X } from 'lucide-react'
import { Badge, Button, EmptyState, Input, Modal, StatusPill } from '@/components/ui'
import Card from '@/components/ui/Card'
import { KIND_LABELS, TAXONOMY_KINDS, type TaxonomyKind, type TaxonomyRow } from '@/lib/product-taxonomy'
import { listRow, springSnappy, stagger } from '@/lib/motion'

/**
 * Product Master — the nomenclature masters, shared with the DAM. Both apps
 * read and write the same table, so a value retired here disappears from the
 * DAM's Master Hub too.
 */
export default function ProductMasterClient({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<TaxonomyRow[]>([])
  const [kind, setKind] = useState<TaxonomyKind>('sub_category')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showInactive, setShowInactive] = useState(false)

  const [label, setLabel] = useState('')
  const [code, setCode] = useState('')
  const [reason, setReason] = useState('')
  const [removing, setRemoving] = useState<TaxonomyRow | null>(null)
  const [removeReason, setRemoveReason] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/taxonomy')
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      setRows(body.values as TaxonomyRow[])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const visible = useMemo(() => {
    const forKind = rows.filter(r => r.kind === kind)
    return showInactive ? forKind : forKind.filter(r => r.is_active)
  }, [rows, kind, showInactive])

  const counts = useMemo(() => {
    const out: Partial<Record<TaxonomyKind, number>> = {}
    for (const r of rows) if (r.is_active) out[r.kind] = (out[r.kind] ?? 0) + 1
    return out
  }, [rows])

  async function add() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/taxonomy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, label, code, reason }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      setLabel(''); setCode(''); setReason('')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function deactivate() {
    if (busy || !removing) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/taxonomy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rowId: removing.row_id, reason: removeReason }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
      setRemoving(null); setRemoveReason('')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl brand-gradient">
          <Boxes className="h-5 w-5 text-[var(--primary-foreground)]" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-display text-base font-bold leading-tight sm:text-lg" style={{ color: 'var(--text-primary)' }}>
            Product Master
          </h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-tertiary)' }}>
            The nomenclature masters, shared live with the DAM
          </p>
        </div>
      </div>

      {/* Kind tabs */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {TAXONOMY_KINDS.map(k => (
          <button
            key={k}
            role="tab"
            aria-selected={k === kind}
            onClick={() => setKind(k)}
            className="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
            style={{
              background: k === kind ? 'var(--brand-primary)' : 'var(--bg-white)',
              color: k === kind ? 'var(--primary-foreground)' : 'var(--text-secondary)',
              borderColor: k === kind ? 'var(--brand-primary)' : 'var(--border-primary)',
            }}
          >
            {KIND_LABELS[k]}
            {counts[k] != null && (
              <span className="ml-1.5 font-mono tabular-nums opacity-70">{counts[k]}</span>
            )}
          </button>
        ))}
      </div>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={springSnappy}
            role="alert"
            className="flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm"
            style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {canManage && (
        <Card title={`Add to ${KIND_LABELS[kind]}`} subtitle="Available in both apps immediately. A reason is required and is kept on the record.">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>Name</label>
              <Input value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Kurta" className="w-full text-sm" />
            </div>
            <div className="w-28">
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>Code</label>
              <Input
                value={code}
                onChange={e => setCode(e.target.value.toUpperCase())}
                placeholder="KUR"
                maxLength={4}
                className="w-full font-mono text-sm"
              />
            </div>
            <div className="min-w-[200px] flex-[2]">
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>Reason</label>
              <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Why is this being added?" className="w-full text-sm" />
            </div>
            <Button onClick={add} loading={busy} disabled={busy}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </Button>
          </div>
        </Card>
      )}

      <Card
        title={KIND_LABELS[kind]}
        subtitle={`${visible.length} value${visible.length === 1 ? '' : 's'}${showInactive ? ' including retired' : ''}`}
      >
        <div className="mb-3 flex justify-end">
          <Button variant="ghost" size="sm" className="text-xs" onClick={() => setShowInactive(v => !v)}>
            {showInactive ? 'Hide retired' : 'Show retired'}
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm" style={{ color: 'var(--text-tertiary)' }}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading masters…
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<Boxes className="h-7 w-7" aria-hidden="true" />}
            title="Nothing here yet"
            hint={canManage ? 'Add the first value above.' : 'An admin can add values here.'}
          />
        ) : (
          <motion.ul className="space-y-2" variants={stagger.container} initial="hidden" animate="visible">
            {visible.map(r => (
              <motion.li
                key={r.row_id}
                variants={listRow}
                className="flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5"
                style={{
                  borderColor: r.is_active ? 'var(--border-primary)' : 'var(--border-soft)',
                  background: r.is_active ? 'var(--bg-white)' : 'var(--bg-muted)',
                  opacity: r.is_active ? 1 : 0.7,
                }}
              >
                <Badge>{r.code}</Badge>
                <span className="font-medium text-sm" style={{ color: 'var(--text-primary)' }}>{r.label}</span>
                {r.is_active
                  ? <StatusPill status="success" label="Active" />
                  : <StatusPill status="error" label="Retired" />}
                <span className="min-w-0 flex-1 truncate text-xs" style={{ color: 'var(--text-tertiary)' }}>
                  {r.is_active
                    ? (r.added_reason ? `Added by ${r.added_by ?? 'unknown'} — ${r.added_reason}` : '')
                    : `Retired by ${r.deactivated_by ?? 'unknown'} — ${r.deactivated_reason ?? ''}`}
                </span>
                {canManage && r.is_active && (
                  <Button variant="ghost" size="sm" className="text-xs" onClick={() => setRemoving(r)}>
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Retire
                  </Button>
                )}
              </motion.li>
            ))}
          </motion.ul>
        )}
      </Card>

      <Modal
        open={removing !== null}
        onClose={() => { setRemoving(null); setRemoveReason('') }}
        title={<span className="flex items-center gap-2"><RotateCcw className="h-5 w-5" aria-hidden="true" />Retire {removing?.label}</span>}
      >
        <p className="mb-3 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Nothing is deleted. The value stops appearing in both apps&apos; dropdowns and tag
          generation; adding the same name again brings it back with its history intact.
        </p>
        <Input
          value={removeReason}
          onChange={e => setRemoveReason(e.target.value)}
          placeholder="Why is this being retired?"
          className="mb-3 w-full text-sm"
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setRemoving(null); setRemoveReason('') }}>Cancel</Button>
          <Button variant="danger" onClick={deactivate} loading={busy} disabled={busy || removeReason.trim().length < 5}>
            <Check className="h-4 w-4" aria-hidden="true" />
            Retire value
          </Button>
        </div>
      </Modal>
    </div>
  )
}
