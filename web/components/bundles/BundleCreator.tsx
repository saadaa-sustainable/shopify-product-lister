'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, Search } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { CARD, CARD_BODY, CARD_HEAD, CHIP, EYEBROW, FIELD, H_CARD, SUB, TONE } from '@/lib/ui-chrome'
import { MAX_SLOTS, type BundleChoice } from '@/lib/bundles'

const STORE_ADMIN = 'https://admin.shopify.com/store/saadaa-design'
const SLOT_OPTIONS = [2, 3, 4, 5, 6]

interface SourceProduct {
  handle: string
  title: string
  colour: string
  image: string | null
  status: string
  totalInventory: number | null
}

interface CreatedResult {
  metaobject: { id: string; handle: string }
  product: { id: string; handle: string; title: string }
  warnings: string[]
}

/**
 * Build a Pick Any N bundle.
 *
 * Every product found is chosen by default — a bundle normally offers the whole
 * family, so making someone tick twelve boxes to get the common case backwards.
 * Unticking is the exception, which is what the UI should cost.
 */
export default function BundleCreator({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const toast = useToast()

  const [title, setTitle] = useState('')
  const [slotCount, setSlotCount] = useState(5)
  const [family, setFamily] = useState('')
  const [price, setPrice] = useState('')
  const [compareAt, setCompareAt] = useState('')

  const [tag, setTag] = useState('')
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState<SourceProduct[] | null>(null)
  /** handle -> colour label. Presence means chosen. */
  const [picked, setPicked] = useState<Record<string, string>>({})

  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<CreatedResult | null>(null)

  const choices: BundleChoice[] = useMemo(
    () => Object.entries(picked).map(([handle, color]) => ({ handle, color })),
    [picked],
  )

  const search = useCallback(async () => {
    const term = tag.trim()
    if (!term) return
    setSearching(true)
    try {
      const res = await fetch(`/api/shopify/bundles/source?tag=${encodeURIComponent(term)}`)
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      const products: SourceProduct[] = data.products
      setFound(products)
      // Choose everything up front; the whole family is the normal bundle.
      setPicked(Object.fromEntries(products.map(p => [p.handle, p.colour])))
      if (products.length === 0) toast.show(`No active products carry the tag "${term}".`, { tone: 'error' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' })
    } finally {
      setSearching(false)
    }
  }, [tag, toast])

  const toggle = useCallback((p: SourceProduct) => {
    setPicked(prev => {
      const next = { ...prev }
      if (next[p.handle] !== undefined) delete next[p.handle]
      else next[p.handle] = p.colour
      return next
    })
  }, [])

  const submit = useCallback(async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/shopify/bundles/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, slotCount, choices, price, compareAtPrice: compareAt, family }),
      })
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error ?? 'Create failed')
      setResult(data)
      toast.show(`Created "${title}" as a draft.`, { tone: 'success' })
      onDone()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Create failed', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }, [title, slotCount, choices, price, compareAt, family, toast, onDone])

  /** Blocking problems first; the slot-count note is advice, not a blocker. */
  const blockers = useMemo(() => {
    const out: string[] = []
    if (!title.trim()) out.push('Give the bundle a name.')
    if (choices.length < 2) out.push('Choose at least two products.')
    if (!/^\d+(\.\d{1,2})?$/.test(price)) out.push('Enter a price.')
    return out
  }, [title, choices, price])

  const thin = choices.length > 0 && choices.length < slotCount

  if (result) {
    return (
      <div className={CARD}>
        <div className={CARD_BODY}>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-[var(--success-mid)]" />
            <div className="min-w-0">
              <h3 className={H_CARD}>{result.product.title} created as a draft</h3>
              <p className={SUB}>
                Combo <span className="font-medium">{result.metaobject.handle}</span> with {slotCount} slots, wired to
                the product. Review it in Shopify, then publish when you are happy.
              </p>
              {result.warnings.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {result.warnings.map(w => (
                    <li key={w} className="flex items-start gap-2 text-[12.5px] text-[var(--warning-text)]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => window.open(`${STORE_ADMIN}/products/${result.product.id.split('/').pop()}`, '_blank')}
                  icon={<ExternalLink className="h-4 w-4" />}
                >
                  Open in Shopify
                </Button>
                <Button variant="ghost" onClick={onCancel}>
                  Done
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={CARD}>
      <div className={CARD_HEAD}>
        <div className="min-w-0">
          <h3 className={H_CARD}>New bundle</h3>
          <p className={SUB}>Creates a draft product and its combo. Nothing goes live until you publish it.</p>
        </div>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      <div className={`${CARD_BODY} space-y-6`}>
        {/* 1 — identity */}
        <section className="grid gap-4 sm:grid-cols-2">
          <Field label="Bundle name" hint="Shown on the product page">
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Pick Any 5 Cotton Pant" className={FIELD} />
          </Field>
          <Field label="Family" hint="Only used for the merchandising tag">
            <input value={family} onChange={e => setFamily(e.target.value)} placeholder="cotton pant" className={FIELD} />
          </Field>
        </section>

        {/* 2 — slots */}
        <section>
          <h4 className={EYEBROW}>How many does the shopper pick?</h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SLOT_OPTIONS.map(n => (
              <button
                key={n}
                type="button"
                onClick={() => setSlotCount(n)}
                aria-pressed={slotCount === n}
                className={`rounded-lg border px-3.5 py-2 text-[12.5px] font-semibold transition-colors ${
                  slotCount === n
                    ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-white)]'
                    : 'border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]'
                }`}
              >
                Pick Any {n}
              </button>
            ))}
            {slotCount > MAX_SLOTS && <span className="text-[12.5px] text-[var(--text-tertiary)]">Max {MAX_SLOTS}</span>}
          </div>
        </section>

        {/* 3 — choices */}
        <section>
          <h4 className={EYEBROW}>Which colours can they choose from?</h4>
          <div className="mt-2 flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-[var(--text-tertiary)]" />
              <input
                value={tag}
                onChange={e => setTag(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    search()
                  }
                }}
                placeholder="Style tag, e.g. SDCP"
                aria-label="Style tag"
                className={`${FIELD} pl-9`}
              />
            </div>
            <Button onClick={search} disabled={!tag.trim()} loading={searching}>
              Find
            </Button>
          </div>

          {found && found.length > 0 && (
            <>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-[12px] text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">{choices.length}</span> of {found.length}{' '}
                  chosen
                </span>
                <div className="flex gap-3 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setPicked(Object.fromEntries(found.map(p => [p.handle, p.colour])))}
                    className="font-medium text-[var(--text-secondary)] underline-offset-2 hover:underline"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setPicked({})}
                    className="font-medium text-[var(--text-secondary)] underline-offset-2 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {thin && (
                <p className={`${CHIP} ${TONE.warning} mt-2`}>
                  <AlertTriangle className="h-3 w-3" />
                  {choices.length} colours for {slotCount} slots — a shopper cannot pick a different colour each time
                </p>
              )}

              <ul className="mt-2.5 grid max-h-[320px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                {found.map(p => {
                  const on = picked[p.handle] !== undefined
                  return (
                    <li key={p.handle}>
                      <label
                        className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors ${
                          on
                            ? 'border-[var(--text-primary)] bg-[var(--bg-page-alt)]'
                            : 'border-[var(--border-soft)] bg-[var(--bg-white)] hover:bg-[var(--bg-page-alt)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(p)}
                          aria-label={`Include ${p.colour}`}
                          className="h-4 w-4 flex-none accent-[var(--text-primary)]"
                        />
                        {p.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image} alt="" loading="lazy" className="h-10 w-[30px] flex-none rounded object-cover" />
                        ) : (
                          <span className="h-10 w-[30px] flex-none rounded bg-[var(--bg-muted)]" />
                        )}
                        <span className="min-w-0 flex-1">
                          {on ? (
                            <input
                              value={picked[p.handle]}
                              onChange={e => setPicked(prev => ({ ...prev, [p.handle]: e.target.value }))}
                              onClick={e => e.preventDefault()}
                              aria-label={`Colour label for ${p.title}`}
                              className="w-full rounded border border-[var(--border-soft)] bg-[var(--bg-white)] px-1.5 py-0.5 text-[12.5px] font-semibold text-[var(--text-primary)]"
                            />
                          ) : (
                            <span className="block truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
                              {p.colour}
                            </span>
                          )}
                          <span className="mt-0.5 block truncate text-[10.5px] text-[var(--text-tertiary)]">
                            stock {p.totalInventory ?? '—'}
                          </span>
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>

        {/* 4 — price */}
        <section className="grid gap-4 sm:grid-cols-2">
          <Field label="Bundle price" hint="What the shopper pays">
            <input value={price} onChange={e => setPrice(e.target.value)} placeholder="2500" inputMode="decimal" className={FIELD} />
          </Field>
          <Field label="Compare at" hint="Optional strike-through">
            <input value={compareAt} onChange={e => setCompareAt(e.target.value)} placeholder="3495" inputMode="decimal" className={FIELD} />
          </Field>
        </section>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-soft)] pt-4">
          <Button onClick={submit} loading={saving} disabled={blockers.length > 0}>
            Create bundle
          </Button>
          {blockers.length > 0 ? (
            <span className="text-[12.5px] text-[var(--text-tertiary)]">{blockers.join(' ')}</span>
          ) : (
            <span className="text-[12.5px] text-[var(--text-tertiary)]">
              Created as a draft — publish it in Shopify when you are ready.
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12.5px] font-semibold text-[var(--text-primary)]">{label}</span>
      {hint && <span className="mb-1.5 block text-[11.5px] text-[var(--text-tertiary)]">{hint}</span>}
      <span className="mt-1 block">{children}</span>
    </label>
  )
}
