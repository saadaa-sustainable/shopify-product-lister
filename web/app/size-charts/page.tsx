'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useToast } from '@/components/ui/Toast'
import { useUrlParam } from '@/lib/use-url-param'
import { gridFromStrings, cellOf } from '@/lib/size-chart-grid'
import { orderSizes } from '@/lib/size-charts'
import type { ChartTable } from '@/lib/size-charts'
import { describe as describeDiff } from '@/lib/size-chart-history'
import { ChartListView } from '@/components/size-charts/ChartListView'
import { EditorHeader } from '@/components/size-charts/EditorHeader'
import { LayoutPreview } from '@/components/size-charts/LayoutPreview'
import { AssignmentPanel } from '@/components/size-charts/AssignmentPanel'
import { SizeTablePanel } from '@/components/size-charts/SizeTablePanel'
import { ResourcePicker } from '@/components/size-charts/ResourcePicker'
import { HistoryModal } from '@/components/size-charts/HistoryModal'
import { ProductListModal } from '@/components/size-charts/ProductListModal'
import { CompareModal } from '@/components/size-charts/CompareModal'
import { DriftModal } from '@/components/size-charts/DriftModal'
import { ConfirmWriteModal, ConfirmDeleteModal } from '@/components/size-charts/ConfirmDialogs'
import {
  type ChartRow, type Payload, type Draft, type HistoryEntry, type Matched, type DriftReport,
  type Busy, type StatusFilter, type SortKey, type PendingWrite, type ProductLite,
  draftFrom, blankDraft, plural, ruleSummary, type ChartTemplate, type ProductChartHit, type HistorySnap,
} from '@/components/size-charts/model'

const API = '/api/shopify/size-charts'

async function post<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error || 'Failed')
  return j as T
}

/** useSearchParams needs a Suspense boundary above it; this is the only reason for the wrapper. */
export default function SizeChartsPage() {
  return <Suspense fallback={null}><SizeChartsScreen /></Suspense>
}

/** The screen has two states: the list of charts, and one chart open. All state and every
 *  network call live here; the components under components/size-charts are presentational. */
function SizeChartsScreen() {
  const { show } = useToast()
  const fail = (e: unknown, fallback: string) => show(e instanceof Error ? e.message : fallback, { tone: 'error' })

  /* ── data ── */
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => {
    setData(null); setError(null)
    fetch(API).then(r => r.json())
      .then(j => { if (j.charts) setData(j); else throw new Error(j.error || 'Load failed') })
      .catch(e => setError(e instanceof Error ? e.message : 'Load failed'))
  }
  useEffect(load, [])

  /* ── list ── */
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sort, setSort] = useState<SortKey>('updated')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [viewing, setViewing] = useState<{ name: string; count: number; products: ProductLite[] } | null>(null)
  const [viewingId, setViewingId] = useState<string | null>(null)

  const rows = useMemo(() => {
    if (!data) return []
    const needle = q.trim().toLowerCase()
    return data.charts
      .filter(c =>
        (statusFilter === 'all') || (statusFilter === 'deleted' && !!c.deleted) ||
        (!c.deleted && statusFilter === 'draft' && c.hasDraft) ||
        // A chart whose only products are unpublished is still assigned — it is not "Unassigned".
        (!c.deleted && statusFilter === 'assigned' && (c.products > 0 || c.productsDraft > 0)) ||
        (!c.deleted && statusFilter === 'unassigned' && !c.products && !c.productsDraft))
      .filter(c => !needle || c.id.includes(needle) || (c.name ?? '').toLowerCase().includes(needle) ||
        c.rules.some(r => r.value.toLowerCase().includes(needle)) || c.headers.some(h => h.toLowerCase().includes(needle)))
      .sort((a, b) => sort === 'products' ? b.products - a.products
        : sort === 'name' ? (a.name ?? '').localeCompare(b.name ?? '')
        : (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
  }, [data, q, statusFilter, sort])

  /* ── editor ── */
  const [draft, setDraft] = useState<Draft | null>(null)
  /** The draft as it was when opened, so Save and Publish know whether there is anything to write. */
  const [baseline, setBaseline] = useState<string>('')
  const patch = (p: Partial<Draft>) => setDraft(d => d && ({ ...d, ...p }))
  const dirty = !!draft && JSON.stringify(draft) !== baseline
  const [tableOpen, setTableOpen] = useState(false)
  const [pickerFor, setPickerFor] = useState<number | null>(null)
  const [matched, setMatched] = useState<Matched | null>(null)
  const [productHits, setProductHits] = useState<ProductChartHit[]>([])
  const [compare, setCompare] = useState(false)
  const [matching, setMatching] = useState(false)
  const [showMatched, setShowMatched] = useState(false)
  const [history, setHistory] = useState<HistoryEntry[] | null>(null)
  const [showHistory, setShowHistory] = useState(false)

  /* ── shared ── */
  const [busy, setBusy] = useState<Busy>(null)
  const [confirmWrite, setConfirmWrite] = useState<PendingWrite | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null)
  const [drift, setDrift] = useState<DriftReport | null>(null)

  const current = draft && data ? data.charts.find(c => c.id === draft.id) : undefined

  /* The match count is live, not something you ask for. Debounced so typing a tag does not fire
     a catalogue scan on every keystroke. This effect is the only owner of `matched`: handlers
     must not clear it, because re-emitting an identical rule (picking the suggestion you already
     typed) leaves the key unchanged, and a cleared count would then never come back. */
  const ruleKey = draft ? JSON.stringify([draft.rules, draft.match]) : ''
  useEffect(() => {
    if (!draft) return
    const usable = draft.rules.filter(r => r.kind === 'all' || r.value.trim())
    if (!usable.length) { setMatched(null); return }
    let live = true
    setMatching(true)
    const t = setTimeout(() => {
      post<Matched>({ action: 'match', id: draft.id, rules: usable, match: draft.match })
        .then(j => { if (live) setMatched(j) }).catch(() => {})
        .finally(() => { if (live) setMatching(false) })
    }, 500)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleKey])

  /* Searching a product name finds nothing in the chart list, so ask Shopify which chart that
     product actually carries and offer it above the rows. */
  useEffect(() => {
    const term = q.trim()
    if (term.length < 3) { setProductHits([]); return }
    let live = true
    const t = setTimeout(() => {
      post<{ products: ProductChartHit[] }>({ action: 'whichchart', id: 'search', q: term })
        .then(j => { if (live) setProductHits(j.products ?? []) }).catch(() => {})
    }, 400)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  /* The open chart lives in the URL (?chart=<id>, or ?chart=new). Refresh keeps it, Back returns
     to the list, and the sidebar link — which points at the bare path — closes it. */
  const [chartParam, setChartParam] = useUrlParam('chart')
  const open = (c?: ChartRow, template?: ChartTemplate) => {
    // A deleted chart opens as "new" so Publish is live: publishing it is the restore.
    const d = c ? { ...draftFrom(c), isNew: !!c.deleted } : { ...blankDraft(), ...(template ? { sizes: template.sizes, headers: template.headers, note: template.note } : {}) }
    setDraft(d); setBaseline(JSON.stringify(d)); setMatched(null); setShowMatched(false)
    setChartParam(c ? c.id : 'new', { push: true })
  }
  const close = () => { setDraft(null); setTableOpen(false); setChartParam(null) }

  // Follow the URL: on first load with ?chart=, and whenever it changes underneath us.
  useEffect(() => {
    if (!data) return
    if (!chartParam) { if (draft) { setDraft(null); setTableOpen(false) } ; return }
    if (draft && (draft.id === chartParam || (chartParam === 'new' && draft.isNew))) return
    const c = chartParam === 'new' ? undefined : data.charts.find(x => x.id === chartParam)
    if (chartParam !== 'new' && !c) { setChartParam(null); return }
    const d = c ? { ...draftFrom(c), isNew: !!c.deleted } : blankDraft()
    setDraft(d); setBaseline(JSON.stringify(d)); setMatched(null); setShowMatched(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartParam, data])

  const tableFromDraft = (d: Draft): ChartTable => {
    const g = gridFromStrings(d.sizes, d.headers, d.cells)
    return {
      headers: g.headers,
      rows: Object.fromEntries(g.sizes.map(s => [s, Object.fromEntries(g.headers.map(h => [h, cellOf(g, s, h)]))])),
      ...(d.name.trim() ? { name: d.name.trim() } : {}),
      ...(d.note.trim() ? { note: d.note.trim() } : {}),
    }
  }

  /** Wrap a mutation: busy flag, toast on either outcome, reload after. */
  const run = (kind: Exclude<Busy, null>, fn: () => Promise<string | void>, fallback: string, reload = true) => async () => {
    setBusy(kind)
    try {
      const msg = await fn()
      if (msg) show(msg, { tone: 'success' })
      if (reload) load()
    } catch (e) { fail(e, fallback) }
    finally { setBusy(null) }
  }

  const conflicts = matched?.conflicts ?? []
  const blocked = conflicts.length ? `${plural(conflicts.length, 'matching product')} already on another chart — fix the conditions first` : undefined

  const submit = (action: 'save' | 'publish') => {
    if (!draft) return
    const g = gridFromStrings(draft.sizes, draft.headers, draft.cells)
    if (!g.headers.length || !g.sizes.length) { show('Add at least one size and one measurement', { tone: 'error' }); return }
    if (action === 'publish' && blocked) { show(blocked, { tone: 'error' }); return }
    // A draft lives in the app's own store and touches nothing shoppers see, so it saves straight
    // away. Only publish and apply — the storefront writes — go through the confirm dialog.
    if (action === 'save') {
      void run('save', async () => {
        await post({ action, id: draft.id, table: tableFromDraft(draft), rules: draft.rules, match: draft.match })
        // What is on screen is now what is saved, so Save goes quiet until the next edit.
        setBaseline(JSON.stringify({ ...draft, isNew: false })); patch({ isNew: false })
        return 'Draft saved — the site is unchanged until you publish'
      }, 'Save failed')()
      return
    }
    const next = tableFromDraft(draft)
    const live = current ? tableFromDraft(draftFrom(current)) : null
    const diff = describeDiff(live, next)
    const onProducts = (current?.products ?? 0) + (current?.productsDraft ?? 0)
    const hasRules = draft.rules.some(r => r.kind === 'all' || r.value.trim())
    setConfirmWrite({
      title: current ? 'Publish these changes?' : 'Publish this size chart?',
      detail: current
        ? `${diff.length ? `${diff.length} change${diff.length === 1 ? '' : 's'} go live` : 'No table changes'} in ${data?.theme || 'the theme'} · ${plural(onProducts, 'product')} already on this chart get the new values${hasRules ? ' · matching products with no chart yet are assigned' : ''}.`
        : `Add the chart to ${data?.theme || 'the theme'}${hasRules ? ' and assign it to matching products that have no chart yet' : ''}. Shoppers will see these measurements.`,
      diff,
      run: run('publish', async () => {
        const j = await post<{ productsRestamped: number; applied: number; skipped: number }>({ action, id: draft.id, table: next, rules: draft.rules, match: draft.match })
        close()
        const bits = [`${plural(j.productsRestamped, 'product')} refreshed`]
        if (j.applied) bits.push(`${j.applied} newly assigned`)
        if (j.skipped) bits.push(`${j.skipped} left on another chart`)
        return `Published · ${bits.join(' · ')}`
      }, 'Publish failed') })
  }

  const forget = (id: string) => setConfirmWrite({
    title: 'Remove this deleted chart from the list?', detail: 'Its history goes too. Nothing on the site changes — the chart is already gone.',
    run: run('delete', async () => { await post({ action: 'forget', id }); return 'Removed from the list' }, 'Could not remove'),
  })

  const applyRules = () => draft && (blocked ? show(blocked, { tone: 'error' }) : setConfirmWrite({
    title: 'Apply product assignments?', detail: 'Point every matching product in Shopify at this published chart. Existing assignments may be replaced.',
    run: run('apply', async () => { const j = await post<{ applied: number }>({ action: 'apply', id: draft.id, rules: draft.rules, match: draft.match }); return `${plural(j.applied, 'product')} now use this chart` }, 'Apply failed'),
  }))

  const deleteCharts = run('delete', async () => {
    const ids = confirmDelete ?? []
    for (const id of ids) await post({ action: 'delete', id })
    setConfirmDelete(null); setSelected(new Set())
    if (draft && ids.includes(draft.id)) close()
    return `${plural(ids.length, 'chart')} deleted`
  }, 'Delete failed')

  const duplicate = (id: string) => setConfirmWrite({
    title: 'Duplicate this chart?', detail: 'Create a separate draft copy in Shopify. No products will be reassigned.',
    run: run('duplicate', async () => { await post({ action: 'duplicate', id }); return 'Chart duplicated' }, 'Duplicate failed'),
  })

  const bulkUnpublish = () => setConfirmWrite({
    title: `Unpublish ${selected.size} charts?`, detail: 'Remove these charts from the theme. Assigned products keep their existing measurements until reassigned.',
    run: run('unpublish', async () => { for (const id of selected) await post({ action: 'unpublish', id }); setSelected(new Set()); return `${plural(selected.size, 'chart')} unpublished` }, 'Unpublish failed'),
  })

  const reapply = () => setConfirmWrite({
    title: 'Re-apply every chart\'s conditions now?', detail: 'Runs what the nightly job does: products with no chart that match a chart\'s conditions get it, and stale copies are refreshed. Nothing is taken off a chart it already has.',
    run: run('apply', async () => {
      const j = await post<{ productsUpdated: number; flaggedCount?: number; flagged?: DriftReport['products'] }>({ action: 'reapply' })
      /* Products whose chart id points at a different chart are never moved automatically — list them so someone decides. */
      if (j.flaggedCount) setDrift({ count: j.flaggedCount, products: j.flagged ?? [], kind: 'wrong-chart' })
      const done = j.productsUpdated ? `${plural(j.productsUpdated, 'product')} updated` : 'Everything already matched its conditions'
      return j.flaggedCount ? `${done} · ${plural(j.flaggedCount, 'product')} carry another chart — see the list` : done
    }, 'Re-apply failed'),
  })

  const showUncovered = async () => {
    try {
      const j = await post<{ count: number; products: ProductLite[] }>({ action: 'uncovered', id: 'list' })
      setViewing({ name: 'no chart', count: j.count, products: j.products ?? [] })
    } catch (e) { fail(e, 'Could not load products') }
  }

  const bulkApply = () => setConfirmWrite({
    title: `Apply conditions for ${selected.size} charts?`,
    detail: 'Each selected chart points its matching products at itself. A chart whose products already belong to another chart is skipped, not stolen.',
    run: run('apply', async () => {
      let ok = 0
      const skipped: string[] = []
      for (const id of selected) {
        const c = data?.charts.find(x => x.id === id)
        if (!c || c.deleted || !c.rules.length) { if (c) skipped.push(c.name || c.id); continue }
        try { await post({ action: 'apply', id, rules: c.rules, match: c.match }); ok++ }
        catch { skipped.push(c.name || c.id) }
      }
      setSelected(new Set())
      return skipped.length ? `${plural(ok, 'chart')} applied · ${skipped.length} skipped (${skipped.slice(0, 2).join(', ')}${skipped.length > 2 ? '…' : ''})` : `${plural(ok, 'chart')} applied`
    }, 'Apply failed'),
  })

  /* One row per cell — long format, so a chart with four measurements and a chart with two both
     import cleanly into a spreadsheet. */
  const exportCsv = () => {
    if (!data) return
    const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`
    const lines = ['chart_id,chart_name,conditions,match,size,measurement,value']
    for (const c of data.charts) {
      if (c.deleted) continue
      const conds = c.rules.map(ruleSummary).join(' | ')
      for (const size of orderSizes(c.sizes)) {
        for (const h of c.headers) lines.push([c.id, c.name ?? '', conds, c.match, size, h, c.table?.rows?.[size]?.[h] ?? ''].map(esc).join(','))
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `size-charts-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
    URL.revokeObjectURL(url)
    show(`Exported ${plural(data.charts.filter(c => !c.deleted).length, 'chart')}`)
  }

  const markExempt = (ids: string[]) => void run('apply', async () => {
    await post({ action: 'exempt', id: 'exempt', ids, on: true })
    setViewing(v => v ? { ...v, count: v.count - ids.length, products: v.products.filter(pr => !ids.includes(pr.id)) } : v)
    return `${plural(ids.length, 'product')} marked as not needing a chart`
  }, 'Could not update')()

  const restoreVersion = (snap: HistorySnap) => {
    if (!draft) return
    patch({ sizes: orderSizes(Object.keys(snap.rows)).join(', '), headers: snap.headers.join(', '), cells: snap.rows })
    setShowHistory(false)
    show('Version loaded — publish to put it on the site')
  }

  const checkDrift = run('drift', async () => {
    const j = await post<DriftReport>({ action: 'drift', id: 'check' })
    setDrift(j)
    if (j.count === 0) return 'Every product matches its published chart'
  }, 'Check failed', false)

  const resync = () => drift && setConfirmWrite({
    title: 'Re-sync product measurements?', detail: `Replace stale chart copies on ${drift.count} products with their published chart values.`,
    run: run('resync', async () => { const j = await post<{ repaired: number }>({ action: 'resync', id: 'repair' }); setDrift(null); return `${plural(j.repaired, 'product')} repaired` }, 'Re-sync failed'),
  })

  const viewProducts = async (c: ChartRow) => {
    setViewingId(c.id)
    try {
      const j = await post<{ count: number; products: ProductLite[] }>({ action: 'assigned', id: c.id })
      setViewing({ name: c.name || 'Unnamed chart', count: j.count, products: j.products ?? [] })
    } catch (e) { fail(e, 'Could not load products') }
    finally { setViewingId(null) }
  }

  const openHistory = async () => {
    if (!draft) return
    setShowHistory(true); setHistory(null)
    try { setHistory((await post<{ entries: HistoryEntry[] }>({ action: 'history', id: draft.id })).entries) }
    catch (e) { fail(e, 'Could not load history') }
  }

  /* ── overlays shared by both states ── */
  const overlays = (
    <>
      {confirmWrite && <ConfirmWriteModal write={confirmWrite} onCancel={() => setConfirmWrite(null)} />}
      {confirmDelete && <ConfirmDeleteModal count={confirmDelete.length} busy={busy} onConfirm={deleteCharts} onCancel={() => setConfirmDelete(null)} />}
      {drift && <DriftModal drift={drift} busy={busy} onResync={resync} onClose={() => setDrift(null)} />}
      {viewing && <ProductListModal
        grouped={viewing.name === 'no chart'} onExempt={viewing.name === 'no chart' ? markExempt : undefined} busy={busy === 'apply'}
        title={viewing.name === 'no chart' ? `${plural(viewing.count, 'product')} without a chart` : `${plural(viewing.count, 'product')} using ${viewing.name}`} products={viewing.products} empty="Nothing is pointing at this chart yet." onClose={() => setViewing(null)} />}
    </>
  )

  /* ─────────────────────────── editor ─────────────────────────── */
  if (draft) {
    const grid = gridFromStrings(draft.sizes, draft.headers, draft.cells)
    const pickerRule = pickerFor !== null ? draft.rules[pickerFor] : undefined
    return (
      <div>
        {overlays}
        <EditorHeader draft={draft} busy={busy} dirty={dirty} hasDraft={!!current?.hasDraft} blocked={blocked} deleted={!!current?.deleted} productCount={(current?.products ?? 0) + (current?.productsDraft ?? 0)}
          onBack={close} onName={v => patch({ name: v })}
          onSave={() => submit('save')} onPublish={() => submit('publish')}
          onHistory={openHistory} onCompare={() => setCompare(true)} onDuplicate={() => duplicate(draft.id)} onDelete={() => setConfirmDelete([draft.id])} />

        <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)]">
          <LayoutPreview grid={grid} name={draft.name} note={draft.note} onEdit={() => setTableOpen(true)} />
          <AssignmentPanel rules={draft.rules} match={draft.match} matched={matched} matching={matching} busy={busy} blocked={blocked}
            onRules={rules => patch({ rules })}
            onMatch={m => patch({ match: m })}
            onBrowse={setPickerFor} onShowMatched={() => setShowMatched(true)} onApply={applyRules} />
        </div>

        <SizeTablePanel open={tableOpen} draft={draft} matchedSizes={matched?.sizes} onOpenChange={setTableOpen} onDraft={patch} />

        {pickerRule && (pickerRule.kind === 'collection' || pickerRule.kind === 'product') && (
          <ResourcePicker kind={pickerRule.kind} open selected={pickerRule.value ? [pickerRule.value] : []}
            onClose={() => setPickerFor(null)}
            onSelect={values => {
              /* The first pick fills this condition; the rest become conditions of their own,
                 which is what selecting three collections is asking for. */
              const kind = pickerRule.kind
              setDraft(d => {
                if (!d) return d
                const rules = d.rules.map((x, j) => j === pickerFor ? { ...x, value: values[0] } : x)
                values.slice(1).forEach(v => rules.push({ kind, value: v }))
                return { ...d, rules }
              })
            }} />
        )}

        {showHistory && <HistoryModal entries={history} onRestore={restoreVersion} onClose={() => setShowHistory(false)} />}
        {compare && current && data && <CompareModal charts={data.charts} current={current} onClose={() => setCompare(false)} />}
        {showMatched && matched && (
          <ProductListModal title={`${plural(matched.count, 'product')} match these conditions`} products={matched.products} total={matched.count} onClose={() => setShowMatched(false)} />
        )}
      </div>
    )
  }

  /* ─────────────────────────── list ─────────────────────────── */
  return (
    <>
      {overlays}
      <ChartListView
        data={data} error={error} busy={busy} q={q} statusFilter={statusFilter} sort={sort} rows={rows} selected={selected} viewingId={viewingId}
        onSearch={v => { setQ(v); setSelected(new Set()) }}
        onFilter={f => { setStatusFilter(f); setSelected(new Set()) }}
        onSort={setSort}
        onToggle={id => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })}
        onSelectAll={() => setSelected(new Set(rows.map(c => c.id)))}
        onClearSelection={() => setSelected(new Set())}
        onOpen={c => open(c)} onView={viewProducts} onReapply={reapply} onUncovered={showUncovered} onNewFromTemplate={t => open(undefined, t)}
        onDuplicate={c => duplicate(c.id)} onDelete={id => setConfirmDelete([id])} onForget={forget}
        onBulkApply={bulkApply} onExport={exportCsv} productHits={productHits} onOpenChartId={id => { const c = data?.charts.find(x => x.id === id); if (c) open(c) }}
        onBulkDelete={() => setConfirmDelete([...selected])} onBulkUnpublish={bulkUnpublish}
        onDrift={checkDrift} onRefresh={load} />
    </>
  )
}
