'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, Info, LayoutGrid, LayoutList, Loader2, Plus, SquareKanban, X } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import type { TaxonomyKind, TaxonomyRow } from '@/lib/product-taxonomy'
import type { CountKind, TagOverviewGroup } from '@/lib/master-hub'
import { fetchTaxonomyOverview } from './api'
import { TagOverview } from './TagOverview'

interface TaxonomyBoardProps {
  kind: TaxonomyKind
  title: string
  hint: string
  /** Shopify-linked dimension — add/remove re-scans product tags. */
  linked: boolean
  /** product_master column the dimension maps products through — enables counts + tag-wise Overview. */
  overviewField?: CountKind
  values: TaxonomyRow[]
  /** label → mapped product count (overview-capable kinds only). */
  counts: Map<string, number>
  canManage: boolean
}

interface WriteResponse { value?: TaxonomyRow; productsTouched?: number; error?: string }

const inputCls =
  'rounded-[8px] border border-[var(--k-line)] bg-white px-2.5 py-1.5 text-[12px] text-[#2C2420] placeholder:text-[var(--k-mute-2)] focus:outline-none focus:border-[var(--k-sand)]'

/** One taxonomy dimension as a master board — cards, rows and kanban views. */
export function TaxonomyBoard({ kind, title, hint, linked, overviewField, values, counts, canManage }: TaxonomyBoardProps) {
  const router = useRouter()
  const toast = useToast()
  const [pending, startTransition] = useTransition()
  const [view, setView] = useState<'cards' | 'list' | 'kanban'>('cards')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deactivated'>('all')
  const [label, setLabel] = useState('')
  const [code, setCode] = useState('')
  const [reason, setReason] = useState('')
  const [removing, setRemoving] = useState<TaxonomyRow | null>(null)
  const [removeReason, setRemoveReason] = useState('')
  const [overviewValue, setOverviewValue] = useState<TaxonomyRow | null>(null)
  const [overviewGroups, setOverviewGroups] = useState<TagOverviewGroup[]>([])
  const [overviewLoading, setOverviewLoading] = useState(false)

  useEffect(() => {
    if (!overviewValue || !overviewField) return
    let cancelled = false
    setOverviewGroups([])
    setOverviewLoading(true)
    fetchTaxonomyOverview(overviewField, overviewValue.label)
      .then(groups => { if (!cancelled) setOverviewGroups(groups) })
      .catch(() => { if (!cancelled) setOverviewGroups([]) })
      .finally(() => { if (!cancelled) setOverviewLoading(false) })
    return () => { cancelled = true }
  }, [overviewValue, overviewField])

  const active = useMemo(() => values.filter(v => v.is_active), [values])
  const inactive = useMemo(() => values.filter(v => !v.is_active), [values])
  // Status-filtered set for the Cards and Rows views (kanban splits by column).
  const statusFiltered = useMemo(() => {
    if (statusFilter === 'active') return active
    if (statusFilter === 'deactivated') return inactive
    return [...active, ...inactive]
  }, [statusFilter, active, inactive])

  async function write(method: 'POST' | 'PATCH', body: Record<string, unknown>): Promise<WriteResponse> {
    const res = await fetch('/api/taxonomy', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = (await res.json()) as WriteResponse
    if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`)
    return json
  }

  const add = () => {
    if (pending) return
    startTransition(async () => {
      try {
        const res = await write('POST', { kind, label, code, reason })
        toast.show(
          linked && res.productsTouched != null
            ? `Added — ${res.productsTouched} products re-scanned against Shopify tags.`
            : 'Added — available in both apps immediately.',
          { tone: 'success' },
        )
        setLabel(''); setCode(''); setReason('')
        router.refresh()
      } catch (e) {
        toast.show(e instanceof Error ? e.message : 'Failed to add', { tone: 'error' })
      }
    })
  }

  const remove = () => {
    if (pending || !removing) return
    const row = removing
    startTransition(async () => {
      try {
        const res = await write('PATCH', { rowId: row.row_id, reason: removeReason })
        toast.show(
          linked && res.productsTouched != null
            ? `Deactivated — cleared from ${res.productsTouched} products and re-scanned.`
            : 'Deactivated — dropdowns lose this option; nothing is deleted.',
          { tone: 'success' },
        )
        setRemoving(null); setRemoveReason('')
        router.refresh()
      } catch (e) {
        toast.show(e instanceof Error ? e.message : 'Failed to deactivate', { tone: 'error' })
      }
    })
  }

  const StatusPill = ({ ok }: { ok: boolean }) => (
    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${ok ? 'bg-[var(--k-green)]/20 text-[var(--k-green)]' : 'bg-[var(--k-mute-2)]/15 text-[var(--k-ink-3)]'}`}>
      {ok ? 'Active' : 'Deactivated'}
    </span>
  )

  // Error Portal case: a Shopify-linked value with ZERO mapped products.
  const isErrorValue = (v: TaxonomyRow) =>
    linked && !!overviewField && v.is_active && (counts.get(v.label) ?? 0) === 0
  const errorTooltip = (v: TaxonomyRow) =>
    `Error Portal: 0 products mapped. No Shopify product carries "${v.label}" (or code ${v.code}) yet — tag the products in Shopify and the next sync brings them into the DAM.`

  // Native title tooltips are unreliable — proper hover tooltip on the ⓘ icon.
  const ErrTip = ({ text }: { text: string }) => (
    <span className="group relative inline-flex cursor-help text-[var(--k-rust)]">
      <Info size={12} aria-label="Error info" />
      <span className="pointer-events-none absolute left-1/2 top-full z-[60] mt-1.5 hidden w-64 -translate-x-1/2 rounded-[10px] bg-[var(--k-ink)] px-3 py-2 text-[11px] font-normal leading-snug text-white shadow-xl group-hover:block">
        {text}
      </span>
    </span>
  )

  const Card = ({ v, showStatus }: { v: TaxonomyRow; showStatus?: boolean }) => {
    const err = isErrorValue(v)
    return (
    <div className={`flex h-full flex-col rounded-[14px] border p-3 shadow-[0_1px_3px_rgba(180,150,120,0.08)] ${
      err ? 'border-[var(--k-rust)]/40 bg-[var(--k-rust)]/6' : 'bg-white border-[var(--k-line)]'
    } ${v.is_active ? '' : 'opacity-70'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-[var(--k-ink)] inline-flex items-center gap-1.5">
          {v.label}
          {err && <ErrTip text={errorTooltip(v)} />}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {showStatus && <StatusPill ok={v.is_active} />}
          <span className="rounded-md bg-[var(--k-chip-bg)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--k-brown)]">{v.code}</span>
        </span>
      </div>
      {overviewField && v.is_active && (
        <p className={`mt-1 text-[10.5px] ${err ? 'font-semibold text-[var(--k-rust)]' : 'text-[var(--k-mute-2)]'}`}>{counts.get(v.label) ?? 0} products mapped</p>
      )}
      {(v.is_active ? v.added_reason : v.deactivated_reason) && (
        <p className="mt-1 text-[10.5px] text-[var(--k-mute-2)] leading-snug line-clamp-2" title={(v.is_active ? v.added_reason : v.deactivated_reason) ?? undefined}>
          {v.is_active ? 'Added' : 'Deactivated'}: {v.is_active ? v.added_reason : v.deactivated_reason}
          {' — '}{v.is_active ? v.added_by : v.deactivated_by}
        </p>
      )}
      {v.is_active && (overviewField || canManage) && (
        <div className="mt-auto flex items-center gap-1.5 pt-1.5">
          {overviewField && (
            <button
              type="button"
              onClick={() => setOverviewValue(v)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--k-line)] bg-[var(--k-paper)] px-2 py-1 text-[11px] font-semibold text-[var(--k-ink-3)] hover:bg-white hover:border-[var(--k-sand)]/60 transition-colors"
            >
              <Eye size={12} aria-hidden /> Overview
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => { setRemoving(v); setRemoveReason('') }}
              disabled={pending}
              className="flex items-center justify-center gap-1 rounded-[8px] border border-[var(--k-rust)]/30 bg-[var(--k-rust)]/8 px-2.5 py-1 text-[11px] font-semibold text-[var(--k-rust)] hover:bg-[var(--k-rust)]/15 transition-colors disabled:opacity-50"
            >
              <X size={11} /> Deactivate
            </button>
          )}
        </div>
      )}
    </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="hscroll flex flex-wrap items-center gap-2 rounded-[18px] border border-[var(--k-line)] bg-[var(--k-paper)] shadow-[var(--k-shadow)] px-3 py-2.5">
        <div className="inline-flex items-center gap-1 rounded-full border border-[var(--k-line)] bg-[var(--k-paper)] p-0.5" role="group" aria-label="Board view">
          {(['cards', 'list', 'kanban'] as const).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => setView(m)}
              aria-pressed={view === m}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                view === m ? 'bg-white text-[var(--k-ink)] shadow-sm border border-[var(--k-line)]' : 'text-[var(--k-mute-2)] hover:text-[var(--k-ink-3)]'
              }`}
            >
              {m === 'cards' ? <LayoutGrid size={12} aria-hidden /> : m === 'list' ? <LayoutList size={12} aria-hidden /> : <SquareKanban size={12} aria-hidden />}
              {m === 'cards' ? 'Cards' : m === 'list' ? 'Rows' : 'Kanban'}
            </button>
          ))}
        </div>
        {view !== 'kanban' && (
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
            className={inputCls}
            aria-label="Status filter"
          >
            <option value="all">Status — all</option>
            <option value="active">Active</option>
            <option value="deactivated">Deactivated</option>
          </select>
        )}
        <span className="text-[11.5px] text-[var(--k-mute-2)]">{hint}</span>
        <span className="ml-auto text-[11.5px] text-[var(--k-mute-2)]">{active.length} active · {inactive.length} deactivated</span>
      </div>

      {/* Add form — reason mandatory */}
      {canManage && (
        <div className="hscroll flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--k-line)] bg-[var(--k-paper)] px-3 py-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--k-mute)]">Add value</span>
          <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Name (e.g. Free Size)" disabled={pending} className={`${inputCls} w-[170px]`} />
          <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={4} disabled={pending} className={`${inputCls} w-[70px] font-semibold text-[var(--k-brown)]`} />
          <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason for addition (required)" disabled={pending} className={`${inputCls} flex-1 min-w-[220px]`} />
          <button
            type="button"
            onClick={add}
            disabled={pending || !label.trim() || !code.trim() || reason.trim().length < 5}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--k-tone-amber)] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[var(--k-tone-amber)] transition-colors disabled:opacity-40"
          >
            {pending ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Add
          </button>
          {linked && <span className="w-full text-[10.5px] text-[var(--k-mute-2)]">Adding re-scans every product&rsquo;s Shopify tags — already-tagged products map instantly.</span>}
        </div>
      )}

      {view === 'cards' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {statusFiltered.map(v => <Card key={v.row_id} v={v} showStatus />)}
          {statusFiltered.length === 0 && (
            <p className="col-span-full py-6 text-center text-[12px] text-[var(--k-mute-2)]">No values for this status.</p>
          )}
        </div>
      ) : view === 'kanban' ? (
        <div className="overflow-x-auto pb-2">
          <div className="flex items-start gap-3 min-w-max">
            {[
              { key: 'Active', items: active, accent: '#4CAF7D' },
              { key: 'Deactivated', items: inactive, accent: '#9A9384' },
            ].map(col => (
              <div key={col.key} className="w-[300px] shrink-0 rounded-[12px] border" style={{ borderColor: `${col.accent}55`, background: `${col.accent}0A` }}>
                <div className="flex items-center justify-between rounded-t-[12px] border-b px-3 py-2" style={{ borderColor: `${col.accent}40`, background: `${col.accent}1F` }}>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: col.accent }}>{col.key}</p>
                  <span className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ background: col.accent }}>{col.items.length}</span>
                </div>
                <div className="flex flex-col gap-2 p-2 max-h-[58vh] overflow-y-auto">
                  {col.items.map(v => <Card key={v.row_id} v={v} />)}
                  {col.items.length === 0 && <p className="px-2 py-3 text-center text-[11px] text-[var(--k-mute-2)]">Empty</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-[18px] border border-[var(--k-line)] bg-[var(--k-paper)] shadow-[var(--k-shadow)] overflow-x-auto">
          <table className="w-full min-w-[900px] text-left">
            <thead>
              <tr className="border-b border-[var(--k-line-4)] bg-[var(--k-paper)]">
                {['Value', 'Code', ...(overviewField ? ['Products'] : []), 'Status', 'Added (by · reason)', 'Deactivated (by · reason)', 'Action'].map(h => (
                  <th key={h} className="px-3 py-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--k-mute-2)] whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F1E6]">
              {statusFiltered.map(v => (
                <tr key={v.row_id} className={`${isErrorValue(v) ? 'bg-[var(--k-rust)]/6 hover:bg-[var(--k-rust)]/10' : 'hover:bg-[var(--k-paper)]'} ${v.is_active ? '' : 'opacity-60'}`}>
                  <td className="px-3 py-2 text-[12.5px] font-semibold text-[var(--k-ink)]">
                    <span className="inline-flex items-center gap-1.5">
                      {v.label}
                      {isErrorValue(v) && <ErrTip text={errorTooltip(v)} />}
                    </span>
                  </td>
                  <td className="px-3 py-2"><span className="rounded-md bg-[var(--k-chip-bg)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--k-brown)]">{v.code}</span></td>
                  {overviewField && (
                    <td className={`px-3 py-2 text-[12px] ${isErrorValue(v) ? 'font-semibold text-[var(--k-rust)]' : 'text-[var(--k-ink-3)]'}`}>
                      {v.is_active ? (counts.get(v.label) ?? 0) : '—'}
                    </td>
                  )}
                  <td className="px-3 py-2"><StatusPill ok={v.is_active} /></td>
                  <td className="px-3 py-2 text-[11px] text-[var(--k-mute-2)] max-w-[240px] truncate" title={v.added_reason ?? ''}>
                    {v.added_by ? `${v.added_by} · ${v.added_reason ?? ''}` : '— (seeded from sheet)'}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-[var(--k-mute-2)] max-w-[240px] truncate" title={v.deactivated_reason ?? ''}>
                    {v.deactivated_by ? `${v.deactivated_by} · ${v.deactivated_reason ?? ''}` : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1.5">
                      {overviewField && v.is_active && (
                        <button
                          type="button"
                          onClick={() => setOverviewValue(v)}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--k-line)] bg-[var(--k-paper)] px-2 py-1 text-[10.5px] font-semibold text-[var(--k-ink-3)] hover:bg-white hover:border-[var(--k-sand)]/60 transition-colors"
                        >
                          <Eye size={10} aria-hidden /> Overview
                        </button>
                      )}
                      {canManage && v.is_active && (
                        <button
                          type="button"
                          onClick={() => { setRemoving(v); setRemoveReason('') }}
                          disabled={pending}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--k-rust)]/30 bg-[var(--k-rust)]/8 px-2 py-1 text-[10.5px] font-semibold text-[var(--k-rust)] hover:bg-[var(--k-rust)]/15 transition-colors disabled:opacity-50"
                        >
                          <X size={10} /> Deactivate
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
              {values.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-[12px] text-[var(--k-mute-2)]">No values yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tag-wise overview — product codes carrying this value */}
      {overviewValue && (
        <TagOverview
          label={overviewValue.label}
          codeChip={overviewValue.code}
          kindTitle={title}
          groups={overviewGroups}
          loading={overviewLoading}
          genderToggle={overviewField !== 'category'}
          onClose={() => setOverviewValue(null)}
        />
      )}

      {/* Deactivate confirm — reason mandatory */}
      {removing && (
        <div
          data-modal-overlay
          className="fixed inset-0 z-[500] flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
          onClick={e => { if (e.target === e.currentTarget && !pending) setRemoving(null) }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl p-5">
            <p className="text-[15px] font-semibold text-[var(--k-ink)]">Deactivate {removing.label} ({removing.code})?</p>
            <p className="mt-1 text-[12px] text-[var(--k-ink-3)] leading-snug">
              Nothing is deleted — the value is deactivated. Dropdowns in both apps lose this option; existing entries keep their stored value.
              {linked && ' Products mapped to it will be cleared and re-scanned against Shopify tags.'}
            </p>
            <textarea
              value={removeReason}
              onChange={e => setRemoveReason(e.target.value)}
              placeholder="Reason for deactivation (required)"
              rows={2}
              disabled={pending}
              className={`${inputCls} mt-3 w-full resize-none`}
            />
            <div className="mt-3 flex items-center justify-end gap-2">
              <button type="button" onClick={() => setRemoving(null)} disabled={pending} className="rounded-[8px] border border-[var(--k-line)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[var(--k-ink-3)] hover:bg-[var(--k-paper)] disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={remove}
                disabled={pending || removeReason.trim().length < 5}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--k-rust)] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#C94545] disabled:opacity-40"
              >
                {pending && <Loader2 size={12} className="animate-spin" />} Deactivate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
