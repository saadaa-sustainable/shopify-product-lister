'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, Plus, Save, Trash2, AlertTriangle, RotateCcw, X, Upload, Users } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { inchesToCm, orderSizes, normaliseHeader, normaliseSize, RULE_LABELS, type ChartTable, type ChartRule, type RuleKind } from '@/lib/size-charts'

interface ChartRow {
  id: string
  name: string | null
  note: string | null
  headers: string[]
  sizes: string[]
  table: ChartTable
  rules: ChartRule[]
  products: number
  hasDraft: boolean
}

interface Payload {
  theme: string
  charts: ChartRow[]
  dangling: { id: string; products: number }[]
  productsTotal: number
  productsUnassigned: number
}

/** The editor works on plain strings so a half-typed row never throws; it is shaped on save. */
interface Draft {
  id: string
  name: string
  note: string
  sizes: string
  headers: string
  cells: Record<string, Record<string, string>>
  rules: ChartRule[]
  isNew: boolean
}

const draftFrom = (c: ChartRow): Draft => ({
  id: c.id,
  name: c.name ?? '',
  note: c.note ?? '',
  sizes: orderSizes(c.sizes).join(', '),
  headers: c.headers.join(', '),
  cells: c.table.rows,
  rules: c.rules ?? [],
  isNew: false,
})

const blankDraft = (): Draft => ({
  id: '', name: '', note: '', sizes: 'S, M, L, XL, 2XL', headers: 'BUST, HIP, LENGTH', cells: {}, rules: [], isNew: true,
})

const splitList = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)

export default function SizeChartsPage() {
  const { show } = useToast()
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [unit, setUnit] = useState<'IN' | 'CM'>('IN')
  const [saving, setSaving] = useState<null | 'save' | 'publish' | 'apply' | 'delete'>(null)
  const [match, setMatch] = useState<{ count: number; products: { id: string; title: string }[] } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const load = () => {
    setData(null); setError(null)
    fetch('/api/shopify/size-charts')
      .then(r => r.json())
      .then(j => { if (j.charts) setData(j); else throw new Error(j.error || 'Load failed') })
      .catch(e => setError(e instanceof Error ? e.message : 'Load failed'))
  }
  useEffect(load, [])

  const rows = useMemo(() => {
    if (!data) return []
    const needle = q.trim().toLowerCase()
    if (!needle) return data.charts
    return data.charts.filter(c =>
      c.id.includes(needle) ||
      (c.name ?? '').toLowerCase().includes(needle) ||
      c.headers.some(h => h.toLowerCase().includes(needle)))
  }, [data, q])

  const headers = draft ? splitList(draft.headers).map(normaliseHeader) : []
  const sizes = draft ? splitList(draft.sizes).map(normaliseSize) : []

  const cell = (size: string, header: string) => draft?.cells[size]?.[header] ?? ''
  const setCell = (size: string, header: string, v: string) =>
    setDraft(d => d && ({ ...d, cells: { ...d.cells, [size]: { ...(d.cells[size] ?? {}), [header]: v } } }))

  const tableFromDraft = (): ChartTable | null => {
    if (!draft) return null
    return {
      headers,
      rows: Object.fromEntries(sizes.map(s => [s, Object.fromEntries(headers.map(h => [h, cell(s, h)]))])),
      ...(draft.name.trim() ? { name: draft.name.trim() } : {}),
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    }
  }

  /** save = draft only, publish = what shoppers see. */
  async function submit(action: 'save' | 'publish') {
    if (!draft) return
    if (!/^[0-9]{3,12}$/.test(draft.id.trim())) { show('Chart id must be 3-12 digits — the value products carry in their metafield', { tone: 'error' }); return }
    if (!headers.length || !sizes.length) { show('Add at least one size and one measurement', { tone: 'error' }); return }
    const table = tableFromDraft()
    setSaving(action)
    try {
      const r = await fetch('/api/shopify/size-charts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id: draft.id.trim(), table, rules: draft.rules }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Failed')
      show(action === 'save'
        ? 'Saved as a draft — nothing has changed on the site yet'
        : `Published · ${j.productsRestamped} product${j.productsRestamped === 1 ? '' : 's'} updated`,
        { tone: 'success' })
      if (action === 'publish') setDraft(null)
      load()
    } catch (e) {
      show(e instanceof Error ? e.message : 'Failed', { tone: 'error' })
    } finally { setSaving(null) }
  }

  async function preview() {
    if (!draft?.rules.length) return
    setMatch(null)
    const r = await fetch('/api/shopify/size-charts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'match', id: draft.id.trim() || '000', rules: draft.rules }),
    })
    const j = await r.json()
    if (r.ok) setMatch({ count: j.count, products: j.products })
    else show(j.error || 'Could not preview', { tone: 'error' })
  }

  /** Point every product the rules select at this chart. */
  async function applyRules() {
    if (!draft) return
    if (!draft.rules.length) { show('Add at least one rule first', { tone: 'error' }); return }
    setSaving('apply')
    try {
      const r = await fetch('/api/shopify/size-charts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply', id: draft.id.trim(), rules: draft.rules }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Apply failed')
      show(`${j.applied} product${j.applied === 1 ? '' : 's'} now use this chart`, { tone: 'success' })
      load()
    } catch (e) {
      show(e instanceof Error ? e.message : 'Apply failed', { tone: 'error' })
    } finally { setSaving(null) }
  }

  async function remove(id: string) {
    setSaving('delete')
    try {
      const r = await fetch('/api/shopify/size-charts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Delete failed')
      show('Chart deleted', { tone: 'success' })
      setConfirmDelete(null); setDraft(null); load()
    } catch (e) {
      show(e instanceof Error ? e.message : 'Delete failed', { tone: 'error' })
    } finally { setSaving(null) }
  }

  /** inches are what we store; CM is a read-only preview */
  const fmt = (v: string) => (unit === 'CM' && v ? inchesToCm(v) : v)

  return (
    <div className="mx-auto max-w-[1480px] space-y-4 px-2 py-3 sm:px-4 sm:py-4 lg:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-neutral-500">
          {data
            ? <>{data.charts.length} charts on {data.theme} · {data.productsTotal - data.productsUnassigned} of {data.productsTotal} products assigned</>
            : 'Loading…'}
        </p>
        <Button variant="secondary" onClick={load} disabled={!data}><RotateCcw className="h-4 w-4" /> Refresh</Button>
        <Button onClick={() => { setDraft(blankDraft()); setUnit('IN'); setMatch(null) }}><Plus className="h-4 w-4" /> New chart</Button>
      </header>

      {data && data.dangling.length > 0 && (
        <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>{data.dangling.length} chart id{data.dangling.length === 1 ? '' : 's'} used by products but missing from the file.</strong>{' '}
            Those PDPs fall back to the Kiwi app instead of rendering instantly:{' '}
            {data.dangling.map(d => `${d.id} (${d.products})`).join(', ')}
          </div>
        </div>
      )}

      {data && data.productsUnassigned > 0 && (
        <p className="text-sm text-neutral-500">
          {data.productsUnassigned} active products carry no chart id — bundles, bags and gift boxes mostly, but check for real garments.
        </p>
      )}

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
        <input
          value={q} onChange={e => setQ(e.target.value)}
          placeholder="Filter by id, name or measurement"
          className="w-full rounded-md border border-neutral-300 py-2 pl-9 pr-3 text-sm"
        />
      </div>

      {error && <EmptyState title="Could not load charts" hint={error} />}
      {!data && !error && <div className="flex justify-center py-16"><Spinner /></div>}

      {data && (
        <div className="overflow-hidden rounded-md border border-neutral-200">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-4 py-2">Chart</th>
                <th className="px-4 py-2">Measurements</th>
                <th className="px-4 py-2">Sizes</th>
                <th className="px-4 py-2 text-right">Products</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map(c => (
                <tr key={c.id} className="border-t border-neutral-100 hover:bg-neutral-50">
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2 font-medium">
                      {c.name || <span className="text-neutral-400">Unnamed chart</span>}
                      {c.hasDraft && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">Unpublished draft</span>}
                    </div>
                    <div className="font-mono text-xs text-neutral-400">{c.id}</div>
                  </td>
                  <td className="px-4 py-2 text-neutral-600">{c.headers.join(' · ')}</td>
                  <td className="px-4 py-2 text-neutral-600">{orderSizes(c.sizes).join(', ')}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <span className={c.products === 0 ? 'text-neutral-400' : ''}>{c.products}</span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Button variant="secondary" onClick={() => { setDraft(draftFrom(c)); setUnit('IN'); setMatch(null) }}>Edit</Button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-neutral-500">No charts match “{q}”.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {draft && (
        <Modal open onClose={() => setDraft(null)} title={draft.isNew ? 'New size chart' : `Edit chart ${draft.id}`}>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-neutral-600">Chart id</span>
                <input
                  value={draft.id} onChange={e => setDraft(d => d && ({ ...d, id: e.target.value }))}
                  disabled={!draft.isNew} placeholder="89208534"
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-sm disabled:bg-neutral-100"
                />
                <span className="mt-1 block text-xs text-neutral-500">
                  {draft.isNew
                    ? 'Must match the value products carry in custom.data_sizing_id_kiwi — the Kiwi permalink id.'
                    : 'Fixed: products are joined to the chart by this id.'}
                </span>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-neutral-600">Name (for this list only)</span>
                <input
                  value={draft.name} onChange={e => setDraft(d => d && ({ ...d, name: e.target.value }))}
                  placeholder="Women Airy Linen V-Neck Short Kurta"
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-neutral-600">Sizes (comma separated)</span>
                <input
                  value={draft.sizes} onChange={e => setDraft(d => d && ({ ...d, sizes: e.target.value }))}
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-neutral-600">Measurements (comma separated)</span>
                <input
                  value={draft.headers} onChange={e => setDraft(d => d && ({ ...d, headers: e.target.value }))}
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm uppercase"
                />
                <span className="mt-1 block text-xs text-neutral-500">
                  Stored upper case — the storefront matches BUST / CHEST / WAIST / HIP / LENGTH case-sensitively.
                </span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-neutral-600">Preview</span>
              <div className="inline-flex overflow-hidden rounded-md border border-neutral-300 text-xs">
                {(['IN', 'CM'] as const).map(u => (
                  <button key={u} onClick={() => setUnit(u)}
                    className={`px-3 py-1 ${unit === u ? 'bg-neutral-900 text-white' : 'bg-white text-neutral-600'}`}>{u}</button>
                ))}
              </div>
              {unit === 'CM' && <span className="text-xs text-neutral-500">converted for preview; inches are what is saved</span>}
            </div>

            <div className="overflow-x-auto rounded-md border border-neutral-200">
              <table className="w-full text-sm">
                <thead className="bg-neutral-50">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs uppercase text-neutral-500">Size</th>
                    {headers.map(h => <th key={h} className="px-3 py-2 text-left text-xs uppercase text-neutral-500">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {sizes.map(s => (
                    <tr key={s} className="border-t border-neutral-100">
                      <td className="px-3 py-1 font-medium">{s}</td>
                      {headers.map(h => (
                        <td key={h} className="px-1 py-1">
                          {unit === 'IN'
                            ? <input
                                value={cell(s, h)} onChange={e => setCell(s, h, e.target.value)}
                                placeholder={'35" - 36"'}
                                className="w-full rounded border border-transparent px-2 py-1 text-sm hover:border-neutral-300 focus:border-neutral-400 focus:outline-none"
                              />
                            : <span className="block px-2 py-1 text-neutral-500">{fmt(cell(s, h))}</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {!sizes.length && (
                    <tr><td colSpan={headers.length + 1} className="px-3 py-6 text-center text-neutral-500">Add sizes above to build the table.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="rounded-md border border-[var(--border-soft)] p-3">
              <div className="mb-1 flex items-center gap-2">
                <Users className="h-4 w-4 text-neutral-500" />
                <span className="text-sm font-medium">Apply to products</span>
              </div>
              <p className="mb-3 text-xs text-neutral-500">
                Every product a rule selects is pointed at this chart. Publish the chart first — a product cannot
                use a chart that is not on the site yet.
              </p>

              {draft.rules.map((r, i) => (
                <div key={i} className="mb-2 flex flex-wrap items-center gap-2">
                  <select
                    value={r.kind}
                    onChange={e => setDraft(d => d && ({ ...d, rules: d.rules.map((x, j) => j === i ? { ...x, kind: e.target.value as RuleKind } : x) }))}
                    className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
                  >
                    {(Object.keys(RULE_LABELS) as RuleKind[]).map(k => <option key={k} value={k}>{RULE_LABELS[k]}</option>)}
                  </select>
                  <input
                    value={r.value}
                    onChange={e => setDraft(d => d && ({ ...d, rules: d.rules.map((x, j) => j === i ? { ...x, value: e.target.value } : x) }))}
                    placeholder={r.kind === 'collection' ? 'airy-linen-collection' : r.kind === 'type' ? 'Women Airy Linen Shorts' : 'SDAS'}
                    className="min-w-[14rem] flex-1 rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
                  />
                  <button
                    onClick={() => setDraft(d => d && ({ ...d, rules: d.rules.filter((_, j) => j !== i) }))}
                    className="rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-red-600" aria-label="Remove rule"
                  ><X className="h-4 w-4" /></button>
                </div>
              ))}

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={() => setDraft(d => d && ({ ...d, rules: [...d.rules, { kind: 'tag', value: '' }] }))}>
                  <Plus className="h-4 w-4" /> Add condition
                </Button>
                <Button variant="secondary" onClick={preview} disabled={!draft.rules.length || !!saving}>
                  Preview match
                </Button>
                <Button onClick={applyRules} disabled={!draft.rules.length || !!saving}>
                  {saving === 'apply' ? <Spinner /> : <Users className="h-4 w-4" />} Apply to matched products
                </Button>
              </div>

              {match && (
                <p className="mt-2 text-xs text-neutral-600">
                  Matched <strong>{match.count}</strong> active product{match.count === 1 ? '' : 's'}
                  {match.products.length > 0 && <> — {match.products.map(p => p.title).slice(0, 4).join(', ')}{match.count > 4 ? ' …' : ''}</>}
                </p>
              )}
            </div>

            <label className="block text-sm">
              <span className="mb-1 block text-neutral-600">Note under the table</span>
              <input
                value={draft.note} onChange={e => setDraft(d => d && ({ ...d, note: e.target.value }))}
                placeholder="NOTE - This size chart is according to body measurement."
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>

            <p className="rounded-md bg-neutral-50 p-3 text-xs text-neutral-600">
              <strong>Save</strong> keeps your work as a draft — the site is untouched.{' '}
              <strong>Publish to site</strong> writes <code>assets/kiwi-charts.json</code> on the live theme and
              re-stamps every product using this chart, so the PDP copy never drifts from the file.
            </p>

            <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] bg-[var(--bg-white)] px-4 py-3">
              <Button variant="secondary" onClick={() => submit('save')} disabled={!!saving}>
                {saving === 'save' ? <Spinner /> : <Save className="h-4 w-4" />} Save
              </Button>
              <Button onClick={() => submit('publish')} disabled={!!saving}>
                {saving === 'publish' ? <Spinner /> : <Upload className="h-4 w-4" />} Publish to site
              </Button>
              <Button variant="secondary" onClick={() => setDraft(null)} disabled={!!saving}><X className="h-4 w-4" /> Close</Button>
              {!draft.isNew && (
                <Button variant="secondary" className="ml-auto text-red-600" onClick={() => setConfirmDelete(draft.id)} disabled={!!saving}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {confirmDelete && (
        <Modal open onClose={() => setConfirmDelete(null)} title="Delete this chart?">
          <p className="text-sm text-neutral-600">
            Chart <code>{confirmDelete}</code> will be removed from the theme file. Products still pointing at it keep
            their own copy until they are reassigned, but any new visitor to a product without a copy falls back to the
            Kiwi app.
          </p>
          <div className="mt-4 flex gap-2">
            <Button className="bg-red-600 hover:bg-red-700" onClick={() => remove(confirmDelete)} disabled={!!saving}>
              {saving === 'delete' ? <Spinner /> : <Trash2 className="h-4 w-4" />} Delete
            </Button>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)} disabled={!!saving}>Cancel</Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
