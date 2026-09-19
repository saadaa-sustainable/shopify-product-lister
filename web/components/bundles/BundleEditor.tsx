'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Clock3, ExternalLink, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { CARD, CARD_BODY, FIELD, TONE, CHIP } from '@/lib/ui-chrome'
import { type Bundle, type BundleChoice, type BundleProduct, offerFor } from '@/lib/bundles'
import { type BundleDraft, isBundleDraftShape, validateBundleDraft } from '@/lib/bundle-workspace'
import type { BundleHistoryEntry } from '@/lib/bundle-history'
import { BundleHistoryModal } from './BundleHistoryModal'

type SourceProduct = { handle: string; title: string; colour: string; image: string | null; totalInventory: number | null }

const money = (v: string) => v && Number.isFinite(Number(v)) ? `₹${Number(v).toLocaleString('en-IN')}` : '—'

function initialDraft(bundle: Bundle, parent: Bundle['parents'][number]): BundleDraft {
  const common = {
    title: parent.title || bundle.displayName,
    slotCount: bundle.slotCount,
    price: parent.price ?? '',
    compareAtPrice: parent.compareAtPrice ?? '',
  }
  return bundle.source === 'combo_family'
    ? { ...common, source: 'combo_family', styleCode: bundle.styleCode ?? '' }
    : (() => {
      const titleCount = Number(parent.title.match(/Pick Any\s+([2-6])/i)?.[1] ?? 0)
      const slotCount = Math.min(6, Math.max(bundle.slotCount, titleCount, ...bundle.slots.map(s => s.index)))
      return { ...common, slotCount, source: 'combo_config' as const,
        slots: Array.from({ length: slotCount }, (_, i) => {
          const existing = bundle.slots.find(s => s.index === i + 1)
          return { index: i + 1, choices: existing?.choices.map(c => ({ ...c })) ?? [] }
        }) }
    })()
}

export function BundleEditor({ bundle, onBack, onSaved }: { bundle: Bundle; onBack: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [parentId, setParentId] = useState(bundle.parents[0]?.id ?? '')
  const parent = bundle.parents.find(p => p.id === parentId) ?? bundle.parents[0]
  const [draft, setDraft] = useState<BundleDraft | null>(parent ? initialDraft(bundle, parent) : null)
  const [baseline, setBaseline] = useState(parent ? JSON.stringify(initialDraft(bundle, parent)) : '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirm, setConfirm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [resolved, setResolved] = useState<BundleProduct[]>([])
  const [preview, setPreview] = useState<SourceProduct[] | null>(null)
  const [previewIncomplete, setPreviewIncomplete] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [searching, setSearching] = useState(bundle.source === 'combo_family' && Boolean(bundle.styleCode?.trim()))
  const [addingTo, setAddingTo] = useState<number | null>(null)
  const [draftReady, setDraftReady] = useState(false)
  const [restored, setRestored] = useState(false)
  const [failure, setFailure] = useState('')
  const [stale, setStale] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [history, setHistory] = useState<BundleHistoryEntry[] | null>(null)
  const allowReload = useRef(false)
  const draftKey = `bundle-draft:${bundle.id}:${parentId}`
  const dirty = draft !== null && JSON.stringify(draft) !== baseline

  useEffect(() => {
    setDraftReady(false)
    const saved = sessionStorage.getItem(draftKey)
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as { baseline?: string; draft?: unknown }
        const original = JSON.parse(parsed.baseline ?? '') as unknown
        if (isBundleDraftShape(parsed.draft) && isBundleDraftShape(original) &&
            parsed.draft.source === bundle.source && original.source === bundle.source) {
          setDraft(parsed.draft); setBaseline(parsed.baseline!); setRestored(true)
        } else sessionStorage.removeItem(draftKey)
      } catch { sessionStorage.removeItem(draftKey) }
    }
    setDraftReady(true)
  }, [draftKey, bundle.source])

  useEffect(() => {
    if (!draftReady || !draft) return
    if (dirty) sessionStorage.setItem(draftKey, JSON.stringify({ baseline, draft }))
    else sessionStorage.removeItem(draftKey)
  }, [draftReady, draft, dirty, draftKey, baseline])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { if (allowReload.current) return; event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (bundle.source !== 'combo_config' || bundle.handles.length === 0) return
    let live = true
    fetch(`/api/shopify/bundles/resolve?handles=${encodeURIComponent(bundle.handles.join(','))}`)
      .then(r => r.json()).then(d => { if (live && !d.error) setResolved(d.products ?? []) })
      .catch(() => {})
    return () => { live = false }
  }, [bundle])

  const lookup = useCallback(async (term: string, byTag: boolean) => {
    if (!term.trim()) return { products: [] as SourceProduct[], incomplete: false }
    const key = byTag ? 'tag' : 'q'
    const res = await fetch(`/api/shopify/bundles/source?${key}=${encodeURIComponent(term.trim())}`)
    const data = await res.json()
    if (!res.ok || data.error) throw new Error(data.error || 'Could not find products')
    return { products: data.products as SourceProduct[], incomplete: data.incomplete === true }
  }, [])

  useEffect(() => {
    if (bundle.source !== 'combo_family' || !bundle.styleCode?.trim()) return
    let active = true
    setSearching(true)
    lookup(bundle.styleCode, true)
      .then(result => { if (active) { setPreview(result.products); setPreviewIncomplete(result.incomplete); setPreviewError('') } })
      .catch(error => { if (active) setPreviewError(error instanceof Error ? error.message : 'Could not load current colours') })
      .finally(() => { if (active) setSearching(false) })
    return () => { active = false }
  }, [bundle.source, bundle.styleCode, lookup])

  const showPreview = useCallback(async () => {
    if (!draft || draft.source !== 'combo_family') return
    setSearching(true)
    setPreviewError('')
    try {
      const result = await lookup(draft.styleCode, true)
      setPreview(result.products)
      setPreviewIncomplete(result.incomplete)
      if (!result.products.length) toast.show('No active colours found for this family.', { tone: 'error' })
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not preview colours'
      setPreviewError(message)
      toast.show(message, { tone: 'error' })
    }
    finally { setSearching(false) }
  }, [draft, lookup, toast])

  const patch = (p: Partial<BundleDraft>) => setDraft(d => d ? { ...d, ...p } as BundleDraft : d)
  const slotPatch = (slotIndex: number, choices: BundleChoice[]) => setDraft(d => {
    if (!d || d.source !== 'combo_config') return d
    return { ...d, slots: d.slots.map(s => s.index === slotIndex ? { ...s, choices } : s) }
  })
  const addProduct = (slotIndex: number, choice: BundleChoice) => {
    if (!draft || draft.source !== 'combo_config') return
    const slot = draft.slots.find(s => s.index === slotIndex)
    if (!slot || slot.choices.some(c => c.handle.toLowerCase() === choice.handle.toLowerCase())) return
    slotPatch(slotIndex, [...slot.choices, { ...choice }])
    setAddingTo(null)
  }

  const back = () => {
    if (dirty && !window.confirm('Discard unsaved bundle changes?')) return
    sessionStorage.removeItem(draftKey)
    onBack()
  }

  const prepareSave = () => {
    if (!draft) return
    const checked = validateBundleDraft(draft)
    setErrors(checked.errors)
    if (!checked.valid) { toast.show('Fix highlighted fields before saving.', { tone: 'error' }); return }
    setConfirm(true)
  }

  const showHistory = async () => {
    setHistoryOpen(true); setHistory(null)
    try {
      const res = await fetch(`/api/shopify/bundles/history?id=${encodeURIComponent(bundle.id)}`)
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error || 'Could not load bundle history')
      setHistory(data.entries)
    } catch (error) {
      setHistoryOpen(false)
      toast.show(error instanceof Error ? error.message : 'Could not load bundle history', { tone: 'error' })
    }
  }

  const save = async () => {
    if (!draft || !parent) return
    setSaving(true)
    try {
      const res = await fetch('/api/shopify/bundles/update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: bundle.id, parentId: parent.id, draft, expected: JSON.parse(baseline), confirmShared: bundle.parents.length > 1 }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        const partial = Array.isArray(data.changed) && data.changed.length ? `Saved: ${data.changed.join(', ')}. Remaining changes did not save. Reload and review before retrying.` : ''
        setFailure([data.error || 'Save failed', partial, data.historyRecorded === false ? 'Edit history did not save; contact an admin.' : ''].filter(Boolean).join(' '))
        setStale(res.status === 409)
        throw new Error(data.error || 'Save failed')
      }
      sessionStorage.removeItem(draftKey); setFailure(''); setStale(false); setRestored(false)
      setBaseline(JSON.stringify(draft)); setConfirm(false); onSaved()
      toast.show(data.historyRecorded === false ? 'Bundle saved, but edit history did not save. Contact an admin.' :
        (data.changed.length ? 'Bundle changes saved.' : 'Bundle already up to date.'),
      { tone: data.historyRecorded === false ? 'error' : 'success' })
    } catch (e) { setConfirm(false); toast.show(e instanceof Error ? e.message : 'Save failed', { tone: 'error' }) }
    finally { setSaving(false) }
  }

  const productByHandle = useMemo(() => new Map(resolved.map(p => [p.handle, p])), [resolved])

  if (!parent || !draft) return <div className="mx-auto max-w-3xl px-4 py-8">
    <Button variant="ghost" onClick={onBack} icon={<ArrowLeft className="h-4 w-4" />}>All bundles</Button>
    <div className={`${CARD} mt-5 ${CARD_BODY}`}>
      <h2 className="text-xl font-semibold">{bundle.displayName}</h2>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">This configuration has no bundle product. Nothing sells it yet; connect a product in Shopify before editing it here.</p>
    </div>
  </div>

  return <div className="mx-auto w-full max-w-[1320px] px-4 pb-12 pt-5 sm:px-6">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <button type="button" onClick={back} className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"><ArrowLeft className="h-4 w-4" /> All bundles</button>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Edit bundle</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Change what shoppers choose and how bundle appears.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${CHIP} ${parent.status === 'ACTIVE' ? TONE.success : TONE.neutral}`}>{parent.status === 'ACTIVE' ? 'Live product' : 'Draft product'}</span>
        <Button variant="secondary" onClick={showHistory} icon={<Clock3 className="h-4 w-4" />}>History</Button>
        <Button onClick={prepareSave} disabled={!dirty}>Save changes</Button>
      </div>
    </div>

    {bundle.parents.length > 1 && <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-[13px] text-[var(--warning-text)]">
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
      <span>{bundle.parents.length} products share these colour settings. Changing choices affects all of them; name and price change only selected product.</span>
    </div>}
    {restored && dirty && <p role="status" className="mb-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-4 py-3 text-[13px]">Unsaved changes restored from this browser.</p>}
    {failure && <div role="alert" className="mb-4 rounded-xl border border-[var(--error-bg)] bg-[var(--error-bg)] px-4 py-3 text-[13px] text-[var(--error-text)]">{failure}{stale && <button type="button" className="ml-2 font-semibold underline" onClick={() => { if (window.confirm('Discard this draft and load latest bundle values?')) { sessionStorage.removeItem(draftKey); allowReload.current = true; window.location.reload() } }}>Load latest</button>}</div>}

    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
      <div className="space-y-5">
        <section className={CARD}>
          <div className="border-b border-[var(--border-soft)] px-4 py-4 sm:px-5"><h2 className="text-base font-semibold">Bundle product</h2><p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">Name and price shoppers see.</p></div>
          <div className={`${CARD_BODY} space-y-4`}>
            {bundle.parents.length > 1 && <Field label="Product to edit" hint="Colour choices remain shared across all linked products."><select aria-label="Product to edit" className={FIELD} value={parentId} onChange={e => { const p = bundle.parents.find(x => x.id === e.target.value); if (!p) return; if (dirty && !window.confirm('Switch product? Unsaved changes stay saved in this browser.')) return; if (dirty && draft) sessionStorage.setItem(draftKey, JSON.stringify({ baseline, draft })); setDraftReady(false); setParentId(p.id); const next = initialDraft(bundle, p); setDraft(next); setBaseline(JSON.stringify(next)); setErrors({}); setRestored(false); setFailure(''); setStale(false) }}>{bundle.parents.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>}
            <Field label="Product name" error={errors.title}><input aria-label="Product name" className={FIELD} value={draft.title} onChange={e => patch({ title: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Selling price" hint="Amount before any checkout-only promotion." error={errors.price}><input aria-label="Selling price" className={FIELD} inputMode="decimal" value={draft.price} onChange={e => patch({ price: e.target.value })} /></Field>
              <Field label="Compare-at price" hint="Optional crossed-out price." error={errors.compareAtPrice}><input aria-label="Compare-at price" className={FIELD} inputMode="decimal" value={draft.compareAtPrice} onChange={e => patch({ compareAtPrice: e.target.value })} /></Field>
            </div>
          </div>
        </section>

        <section className={CARD}>
          <div className="border-b border-[var(--border-soft)] px-4 py-4 sm:px-5"><h2 className="text-base font-semibold">What shoppers choose</h2><p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">{draft.source === 'combo_family' ? 'Current colours follow matching active products automatically.' : 'Select products in each Pick Any slot.'}</p></div>
          <div className={`${CARD_BODY} space-y-5`}>
            {draft.source === 'combo_family' ? <>
              <div className="grid gap-4 sm:grid-cols-2"><Summary label="Items in bundle" value={String(draft.slotCount)} /><Summary label="Product family" value={draft.styleCode} /></div>
              <p className="text-[12.5px] text-[var(--text-secondary)]">Current active colours join automatically. Pack size and product family are locked here because changing them also requires Shopify product setup changes. Create a new bundle for a different family or size.</p>
              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-3" aria-live="polite">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-[13px] font-medium">{!bundle.styleCode?.trim() ? 'No family tag configured' : searching && !preview ? 'Loading current colours…' : previewError ? 'Current colours unavailable' : `${previewIncomplete ? 'At least ' : ''}${preview?.length ?? 0} active products found`}</p><Button variant="secondary" size="sm" loading={searching} disabled={!bundle.styleCode?.trim()} onClick={showPreview}>Refresh colours</Button></div>
                {previewError && <p role="alert" className="text-[12px] text-[var(--error-text)]">{previewError}</p>}
                {previewIncomplete && !previewError && <p className="mb-2 text-[12px] text-[var(--warning-text)]">Showing first 100 matching products; more may be available.</p>}
                {preview && !previewError && <div className="flex flex-wrap gap-2">{preview.map(p => <ProductPill key={p.handle} product={p} />)}</div>}
              </div>
            </> : <>
              {errors.slots && <p role="alert" className="text-[12px] text-[var(--error-text)]">{errors.slots}</p>}
              <p className="text-[12.5px] text-[var(--text-secondary)]">{draft.slotCount} items · each keeps its original FlyBundles colour eligibility.</p>
              {draft.slots.map((slot, si) => <div key={slot.index} className="rounded-xl border border-[var(--border-soft)] p-3 sm:p-4">
                <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Item {slot.index}</h3><span className="text-[12px] text-[var(--text-tertiary)]">{slot.choices.length} colours</span></div>
                <div className="flex flex-wrap gap-2">{slot.choices.map((choice, ci) => {
                  const product = productByHandle.get(choice.handle)
                  return <span key={`${choice.handle}-${ci}`} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-page-alt)] py-1 pl-1 pr-2 text-[12px]">
                    {product?.image && <img src={product.image} alt="" className="h-8 w-7 rounded object-cover" />}
                    <span>{choice.color || product?.title || choice.handle}</span>
                    <button type="button" aria-label={`Remove ${choice.color} from item ${slot.index}`} className="ml-1 rounded p-1 text-[var(--text-tertiary)] hover:text-[var(--error-text)]" onClick={() => slotPatch(slot.index, slot.choices.filter((_, i) => i !== ci))}><Trash2 className="h-3.5 w-3.5" /></button>
                    {(errors[`slots.${si}.choices.${ci}.color`] || errors[`slots.${si}.choices.${ci}.handle`]) && <span className="sr-only">Invalid colour choice</span>}
                  </span>
                })}</div>
                <Button className="mt-3" variant="secondary" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAddingTo(slot.index)}>Restore original colour</Button>
                {addingTo === slot.index && <div className="mt-3 max-h-56 space-y-1 overflow-auto rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] p-2"><p className="px-2 py-1 text-[11.5px] text-[var(--text-tertiary)]">Only original colours for this item are safe to restore. New or moved products need FlyBundles offer review.</p>{(bundle.slots.find(s => s.index === slot.index)?.choices ?? []).filter(c => !slot.choices.some(current => current.handle.toLowerCase() === c.handle.toLowerCase())).map(c => { const p = productByHandle.get(c.handle); return <button type="button" key={c.handle} onClick={() => addProduct(slot.index, c)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-[var(--bg-page-alt)]">{p?.image && <img src={p.image} alt="" className="h-10 w-8 rounded object-cover" />}<span className="min-w-0"><span className="block font-semibold">{c.color}</span><span className="block truncate text-[var(--text-tertiary)]">{p?.title ?? c.handle}</span></span></button> })}</div>}
              </div>)}
            </>}
          </div>
        </section>

        <details className={`${CARD} px-4 py-3 text-[12.5px] text-[var(--text-secondary)]`}><summary className="cursor-pointer font-semibold text-[var(--text-primary)]">Know more: how this bundle works</summary><p className="mt-2">{draft.source === 'combo_family' ? 'A style tag connects this bundle to current active colour products. New matching colours join automatically. This does not use a FlyBundles offer ID.' : 'Each item has its own list of colour products. Existing FlyBundles offer ID stays exactly as it is; editing colours does not change checkout setup.'}</p></details>
      </div>

      <aside className={`${CARD} overflow-hidden lg:sticky lg:top-4`}>
        {parent.image ? <img src={parent.image} alt="" className="h-auto w-full" /> : <div className="flex aspect-[4/3] items-center justify-center bg-[var(--bg-page-alt)] text-[var(--text-tertiary)]">No product image</div>}
        <div className={CARD_BODY}><h2 className="text-[15px] font-semibold">{draft.title || 'Untitled bundle'}</h2><div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--border-soft)] pt-3 text-[12.5px]"><Summary label="Shopper picks" value={`${draft.slotCount} items`} /><Summary label="Selling price" value={money(draft.price)} /><Summary label="Compare at" value={money(draft.compareAtPrice)} /><Summary label="Colour source" value={draft.source === 'combo_family' ? (draft.styleCode || '—') : `${draft.slots.length} slot lists`} /></div>
          {bundle.source === 'combo_config' && <p className="mt-3 text-[11.5px] text-[var(--text-tertiary)]">Offer: {offerFor(parent).id || 'none mapped'} · unchanged by this editor</p>}
          <a href={`https://admin.shopify.com/store/saadaa-design/products/${parent.id.split('/').pop()}`} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-medium underline">Open product in Shopify <ExternalLink className="h-3 w-3" /></a>
        </div>
      </aside>
    </div>

    <Modal open={confirm} onClose={() => !saving && setConfirm(false)} title="Save bundle changes?" width={500}>
      <p className="text-sm text-[var(--text-secondary)]">{parent.status === 'ACTIVE' ? 'This product is live. Saved changes can appear on the storefront immediately.' : 'This product is a draft. Changes stay off the storefront until it is published.'}</p>
      {bundle.parents.length > 1 && <p className="mt-2 text-sm font-medium text-[var(--warning-text)]">Colour settings affect all {bundle.parents.length} linked products.</p>}
      <p className="mt-2 text-[12.5px] text-[var(--text-secondary)]">No product is published or deleted. Existing offer ID remains unchanged.</p>
      <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={() => setConfirm(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save changes</Button></div>
    </Modal>
    {historyOpen && <BundleHistoryModal entries={history} onClose={() => setHistoryOpen(false)} />}
  </div>
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return <div className="block"><span className="mb-1.5 block text-[12.5px] font-semibold text-[var(--text-primary)]">{label}</span>{children}{hint && <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">{hint}</span>}{error && <span role="alert" className="mt-1 block text-[11.5px] text-[var(--error-text)]">{error}</span>}</div>
}

function Summary({ label, value }: { label: string; value: string }) { return <div><p className="text-[var(--text-tertiary)]">{label}</p><p className="mt-0.5 font-semibold text-[var(--text-primary)]">{value}</p></div> }
function ProductPill({ product }: { product: SourceProduct }) { return <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-primary)] bg-[var(--bg-white)] py-1 pl-1 pr-2.5 text-[12px]">{product.image && <img src={product.image} alt="" className="h-6 w-6 rounded-full object-cover" />}{product.colour}</span> }
