'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Pencil, Plus, RotateCcw, Tag as TagIcon, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { IdChip, Status, type StatusTone } from '@/components/kit'
import {
  DEFAULT_DAYS, DEFAULT_LABEL_DAYS, GRACE_MS, defaultTag, diffLaunches, fmtDay, labelWindow, tagWindow, todayIST, validateLaunch,
  type LaunchEntry, type LaunchOrders, type WindowState,
} from '@/lib/launch-tags'

const ADMIN = 'https://admin.shopify.com/store/saadaa-design'
const API = '/api/shopify/launch-tags'
const DAY = 86_400_000

type Draft = { name: string; codes: string; tag: string; tagEdited: boolean; start: string; days: string; label_days: string }
type Pending =
  | { kind: 'save'; index: number | null; next: LaunchEntry[]; lines: string[] }
  | { kind: 'tag'; index: number; e: LaunchEntry; ids: string[]; names: string[] }
  | null

const toDraft = (e?: Partial<LaunchEntry>): Draft => {
  const start = e?.start ?? todayIST()
  return {
    name: e?.name ?? '', codes: (e?.codes ?? []).join(', '), tag: e?.tag ?? defaultTag(start), tagEdited: !!e?.tag,
    start, days: String(e?.days ?? DEFAULT_DAYS), label_days: String(e?.label_days ?? DEFAULT_LABEL_DAYS),
  }
}
const fromDraft = (d: Draft): LaunchEntry => ({
  name: d.name.trim(),
  codes: [...new Set(d.codes.toUpperCase().split(/[\s,]+/).filter(Boolean))],
  tag: d.tag.trim(), start: d.start, days: Number(d.days), label_days: Number(d.label_days),
})

/** Last day inside a window (its end is 00:00 IST the day after). */
const lastDay = (w: WindowState) => fmtDay(w.end - DAY)

function tagStatus(w: WindowState): [StatusTone, string] {
  if (w.phase === 'upcoming') return ['info', `Tagging starts in ${w.startsIn} day${w.startsIn === 1 ? '' : 's'} · ${fmtDay(w.start)}`]
  if (w.phase === 'live') return ['ok', `Tagging · ${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left · until ${lastDay(w)}`]
  return ['muted', `Tagging ended ${lastDay(w)}`]
}
function labelStatus(w: WindowState): [StatusTone, string] {
  if (w.end === w.start) return ['muted', 'No NEW LAUNCH label']
  if (w.phase === 'upcoming') return ['info', `Label from ${fmtDay(w.start)}`]
  if (w.phase === 'live') return ['ok', `Label showing · ${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left · until ${lastDay(w)}`]
  return ['muted', `Label ended ${lastDay(w)}`]
}

/**
 * Launch tags — the shop's launch list (custom.launch_order_tags). One entry per launch drives the Flow that
 * tags orders for 30 days and the NEW LAUNCH photo label for 7; this screen edits the list and checks the
 * orders actually got tagged. `prefill` opens the add form for codes handed over from the checklist.
 */
export default function LaunchTagsPanel({ prefill, onPrefillUsed }: { prefill?: string[] | null; onPrefillUsed?: () => void }) {
  const toast = useToast()
  const [launches, setLaunches] = useState<LaunchEntry[] | null>(null)
  const [raw, setRaw] = useState('[]')
  const [busy, setBusy] = useState(false)
  const [orders, setOrders] = useState<Record<number, LaunchOrders | 'loading' | string>>({})
  const [editing, setEditing] = useState<{ index: number | null; draft: Draft } | null>(null)
  const [pending, setPending] = useState<Pending>(null)
  const [saving, setSaving] = useState(false)

  const loadOrders = useCallback((list: LaunchEntry[]) => {
    const now = Date.now()
    setOrders({})
    list.forEach((e, i) => {
      if (tagWindow(e, now).phase === 'upcoming') return
      setOrders(o => ({ ...o, [i]: 'loading' }))
      fetch(`${API}?orders=${i}`).then(r => r.json())
        .then(j => setOrders(o => ({ ...o, [i]: j.error ? String(j.error) : (j as LaunchOrders) })))
        .catch(() => setOrders(o => ({ ...o, [i]: 'Could not read orders' })))
    })
  }, [])

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const j = await fetch(API).then(r => r.json())
      if (j.error) throw new Error(j.error)
      setLaunches(j.launches); setRaw(j.raw); loadOrders(j.launches)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not read the launch list', { tone: 'error' })
    } finally { setBusy(false) }
  }, [loadOrders, toast])
  useEffect(() => { void load() }, [load])

  // Codes handed over from "End pre-launch" on the checklist: open the add form once the list is in.
  useEffect(() => {
    if (!prefill?.length || launches === null) return
    const listed = launches.find(e => tagWindow(e).phase !== 'ended' && prefill.every(c => e.codes.includes(c)))
    if (listed) toast.show(`${prefill.join(', ')} is already in "${listed.name}"`, { tone: 'info' })
    else setEditing({ index: null, draft: toDraft({ codes: prefill }) })
    onPrefillUsed?.()
  }, [prefill, launches, onPrefillUsed, toast])

  const review = () => {
    if (!editing || !launches) return
    const e = fromDraft(editing.draft)
    const errs = validateLaunch(e)
    if (launches.some((x, i) => i !== editing.index && x.name === e.name)) errs.push('Another launch already has this name')
    if (errs.length) { toast.show(errs.join(' · '), { tone: 'error' }); return }
    const next = editing.index === null ? [...launches, e] : launches.map((x, i) => (i === editing.index ? e : x))
    const lines = diffLaunches(launches, next)
    if (!lines.length) { setEditing(null); return }
    setPending({ kind: 'save', index: editing.index, next, lines })
  }

  const run = async () => {
    if (!pending) return
    setSaving(true)
    try {
      if (pending.kind === 'save') {
        const j = await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ launches: pending.next, expected: raw }) }).then(r => r.json())
        if (j.error) throw new Error(j.error)
        setLaunches(j.launches); setRaw(j.raw); loadOrders(j.launches); setEditing(null)
        toast.show('Launch list saved on Shopify', { tone: 'success' })
      } else {
        const j = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ index: pending.index, name: pending.e.name, ids: pending.ids }) }).then(r => r.json())
        if (j.error) throw new Error(j.error)
        setOrders(o => ({ ...o, [pending.index]: j as LaunchOrders }))
        toast.show(`Tagged ${pending.ids.length} order(s)`, { tone: 'success' })
      }
      setPending(null)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Write failed', { tone: 'error' })
    } finally { setSaving(false) }
  }

  const remove = (i: number) => {
    if (!launches) return
    const next = launches.filter((_, j) => j !== i)
    setPending({ kind: 'save', index: i, next, lines: diffLaunches(launches, next) })
  }

  const setDraft = (patch: Partial<Draft>) => setEditing(ed => {
    if (!ed) return ed
    const d = { ...ed.draft, ...patch }
    // The tag follows the launch month until someone types their own.
    if (patch.start !== undefined && !d.tagEdited) d.tag = defaultTag(d.start)
    return { ...ed, draft: d }
  })

  const now = Date.now()
  // Newest launch first; the stored order (which the Flow doesn't care about) is kept on save.
  const shown = (launches ?? []).map((e, i) => ({ e, i })).sort((a, b) => b.e.start.localeCompare(a.e.start))

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-mid)]">
          The shop&apos;s launch list (<span className="font-mono">custom.launch_order_tags</span>). Each launch tags every order holding
          its codes for <b>{DEFAULT_DAYS} days</b> from launch day (Flow <i>Tag orders with launch products</i>) and shows the{' '}
          <b>NEW LAUNCH</b> label on the product photo for <b>{DEFAULT_LABEL_DAYS} days</b>. Both stop by themselves — add the
          entry on launch day and leave it. Days are India time.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} disabled={busy} className="k-btn">
            {busy ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />} Re-read
          </button>
          <Button size="sm" disabled={launches === null} onClick={() => setEditing({ index: null, draft: toDraft() })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add launch
          </Button>
        </div>
      </div>

      {busy && launches === null && <div className="py-10 text-center"><Spinner /></div>}
      {launches && launches.length === 0 && <EmptyState title="No launches in the list" hint="Add one on launch day — the Flow and the NEW LAUNCH label pick it up straight away." />}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {shown.map(({ e, i }) => {
          const tw = tagWindow(e, now)
          const [tTone, tText] = tagStatus(tw)
          const [lTone, lText] = labelStatus(labelWindow(e, now))
          const o = orders[i]
          const missed = typeof o === 'object' ? o.orders.filter(x => !x.tagged && now - new Date(x.createdAt).getTime() >= GRACE_MS) : []
          return (
            <article key={`${e.name}-${i}`} className="k-panel space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-bold">{e.name}</h3>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-mid)]">
                    <TagIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{e.tag}</span>
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" aria-label={`Edit ${e.name}`} onClick={() => setEditing({ index: i, draft: toDraft(e) })}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="sm" aria-label={`Remove ${e.name}`} onClick={() => remove(i)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">{e.codes.map(c => <IdChip key={c}>{c}</IdChip>)}</div>

              <div className="flex flex-col gap-1 text-sm">
                <Status tone={tTone}>{tText}</Status>
                <Status tone={lTone}>{lText}</Status>
                <span className="text-xs text-[var(--text-tertiary)]">Launch day {fmtDay(tw.start)} · {e.days} days tagging · {e.label_days} days label</span>
              </div>

              {tw.phase !== 'upcoming' && (
                <div className="rounded-xl border border-[var(--border-soft)] px-3 py-2.5 text-sm">
                  {o === undefined || o === 'loading' ? (
                    <span className="flex items-center gap-2 text-[var(--text-mid)]"><Spinner /> Reading orders…</span>
                  ) : typeof o === 'string' ? (
                    <span className="text-[#b42318]">{o}</span>
                  ) : (
                    <div className="space-y-2">
                      <p className="tabular-nums">
                        <b>{o.total}</b> order{o.total === 1 ? '' : 's'} with these codes since launch day ·{' '}
                        <span className="text-[var(--k-green)]"><b>{o.tagged}</b> tagged</span>
                        {o.untagged > 0 && <> · <span className="font-semibold text-[#b42318]">{o.untagged} untagged</span></>}
                        {o.pending > 0 && <> · <span className="text-[var(--text-mid)]">{o.pending} just placed</span></>}
                        {o.capped && <span className="text-[var(--text-mid)]"> (first {o.total} read)</span>}
                      </p>
                      {missed.length > 0 && (
                        <>
                          <p className="text-xs text-[var(--text-mid)]">
                            <AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-[#b42318]" aria-hidden="true" />
                            Missed by the Flow{tw.phase === 'live' ? ' — is “Tag orders with launch products” on?' : ''}
                          </p>
                          <ul className="flex flex-wrap gap-1.5">
                            {missed.slice(0, 40).map(x => (
                              <li key={x.id}>
                                <a href={`${ADMIN}/orders/${x.id.split('/').pop()}`} target="_blank" rel="noreferrer" className="k-id hover:underline">{x.name}</a>
                              </li>
                            ))}
                            {missed.length > 40 && <li className="text-xs text-[var(--text-mid)]">+{missed.length - 40} more</li>}
                          </ul>
                          <Button size="sm" variant="secondary" disabled={saving}
                            onClick={() => setPending({ kind: 'tag', index: i, e, ids: missed.map(x => x.id), names: missed.map(x => x.name) })}>
                            <TagIcon className="h-4 w-4" aria-hidden="true" /> Tag these orders ({missed.length})
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </div>

      <Modal open={editing !== null && pending === null} onClose={() => setEditing(null)} title={editing?.index === null ? 'Add a launch' : 'Edit launch'}>
        {editing && (
          <form className="space-y-3 text-sm" onSubmit={ev => { ev.preventDefault(); review() }}>
            <label className="block">
              <span className="mb-1 block font-semibold">Name</span>
              <input className="k-field" value={editing.draft.name} onChange={ev => setDraft({ name: ev.target.value })} placeholder="The Comfort Edit" required />
            </label>
            <label className="block">
              <span className="mb-1 block font-semibold">Codes</span>
              <input className="k-field font-mono" value={editing.draft.codes} onChange={ev => setDraft({ codes: ev.target.value })} placeholder="SDARP, SDFPK" required />
              <span className="mt-1 block text-xs text-[var(--text-mid)]">SKU prefixes, comma separated. A style code (SDARP) covers every colour; a colour code (SDAWCGG) one new colour.</span>
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block font-semibold">Launch day</span>
                <input type="date" className="k-field" value={editing.draft.start} onChange={ev => setDraft({ start: ev.target.value })} required />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold">Tag orders for</span>
                <input type="number" min={1} max={120} className="k-field" value={editing.draft.days} onChange={ev => setDraft({ days: ev.target.value })} required />
              </label>
              <label className="block">
                <span className="mb-1 block font-semibold">Label for</span>
                <input type="number" min={0} max={120} className="k-field" value={editing.draft.label_days} onChange={ev => setDraft({ label_days: ev.target.value })} required />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block font-semibold">Order tag</span>
              <input className="k-field" value={editing.draft.tag} onChange={ev => setDraft({ tag: ev.target.value, tagEdited: true })} required />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit">Review</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={pending !== null} onClose={() => !saving && setPending(null)}
        title={pending?.kind === 'tag' ? 'Tag these orders?' : 'Save the launch list?'}>
        {pending?.kind === 'save' && (
          <div className="space-y-3 text-sm">
            <p>This writes to Shopify — shop metafield <span className="font-mono">custom.launch_order_tags</span>, read by the order-tag Flow and the NEW LAUNCH label on product pages:</p>
            <ul className="list-disc space-y-1 pl-5">{pending.lines.map(l => <li key={l}>{l}</li>)}</ul>
          </div>
        )}
        {pending?.kind === 'tag' && (
          <div className="space-y-3 text-sm">
            <p>This writes to Shopify — adds the order tag <b>{pending.e.tag}</b> to {pending.ids.length} order(s):</p>
            <p className="font-mono text-xs leading-relaxed">{pending.names.join(', ')}</p>
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" disabled={saving} onClick={() => setPending(null)}>Back</Button>
          <Button disabled={saving} onClick={() => void run()}>
            {saving ? <Spinner /> : null} {pending?.kind === 'tag' ? 'Tag orders' : 'Write to Shopify'}
          </Button>
        </div>
      </Modal>
    </section>
  )
}
