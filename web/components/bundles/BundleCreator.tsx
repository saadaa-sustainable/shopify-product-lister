'use client'

import { useCallback, useMemo, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, ExternalLink, Package, Search, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { CARD, CARD_BODY, CARD_HEAD, CHIP, FIELD, H_CARD, SUB, TONE } from '@/lib/ui-chrome'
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
 * Two panes on purpose: the steps on the left are the decisions, the panel on the
 * right is what you are about to create. A long single-column form made the
 * "create" button the only feedback you got, which is how people ship the wrong
 * bundle — everything that matters is now visible while you are still choosing.
 *
 * Every product found is chosen by default; a bundle normally offers the whole
 * family, so unticking is the exception and that is what costs a click.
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

  const nameOk = !!title.trim()
  const choicesOk = choices.length >= 2
  const priceOk = /^\d+(\.\d{1,2})?$/.test(price)
  const ready = nameOk && choicesOk && priceOk
  const thin = choices.length > 0 && choices.length < slotCount

  const money = (v: string) => (/^\d+(\.\d{1,2})?$/.test(v) ? `₹${Number(v).toLocaleString('en-IN')}` : null)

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
                the product.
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

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* ── Steps ─────────────────────────────────────────────── */}
        <div className="divide-y divide-[var(--border-soft)]">
          <Step n={1} title="Name it" done={nameOk}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Pick Any 5 Cotton Pant"
                  aria-label="Bundle name"
                  className={FIELD}
                />
                <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">Shown on the product page</span>
              </label>
              <label className="block">
                <input
                  value={family}
                  onChange={e => setFamily(e.target.value)}
                  placeholder="cotton pant"
                  aria-label="Family"
                  className={FIELD}
                />
                <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">
                  Family — only used for the tag
                </span>
              </label>
            </div>
          </Step>

          <Step n={2} title="How many does the shopper pick?" done>
            <div
              role="group"
              aria-label="Slot count"
              className="inline-flex overflow-hidden rounded-lg border border-[var(--border-primary)]"
            >
              {SLOT_OPTIONS.map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setSlotCount(n)}
                  aria-pressed={slotCount === n}
                  className={`min-w-[52px] border-r border-[var(--border-soft)] px-3.5 py-2 text-[13px] font-semibold transition-colors last:border-r-0 ${
                    slotCount === n
                      ? 'bg-[var(--text-primary)] text-[var(--bg-white)]'
                      : 'bg-[var(--bg-white)] text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]'
                  }`}
                >
                  {n}
                </button>
              ))}
              {slotCount > MAX_SLOTS && <span className="px-2 text-[12px]">Max {MAX_SLOTS}</span>}
            </div>
            <p className="mt-2 text-[11.5px] text-[var(--text-tertiary)]">
              Each of the {slotCount} slots offers the same colours.
            </p>
          </Step>

          <Step n={3} title="Which colours can they choose from?" done={choicesOk}>
            <div className="flex gap-2">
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

            {!found && (
              <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--border-primary)] px-3.5 py-4 text-[12.5px] text-[var(--text-tertiary)]">
                <Sparkles className="h-4 w-4 flex-none" />
                Search a style tag and every colour in that family is added for you — untick any you do not want.
              </div>
            )}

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
                    {choices.length} colours for {slotCount} slots — a shopper cannot pick a different one each time
                  </p>
                )}

                <ul className="mt-2.5 grid max-h-[300px] gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {found.map(p => {
                    const on = picked[p.handle] !== undefined
                    return (
                      <li key={p.handle}>
                        <div
                          className={`flex items-center gap-2.5 rounded-lg border px-2 py-1.5 transition-colors ${
                            on
                              ? 'border-[var(--text-primary)] bg-[var(--bg-page-alt)]'
                              : 'border-[var(--border-soft)] bg-[var(--bg-white)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggle(p)}
                            aria-pressed={on}
                            aria-label={`${on ? 'Remove' : 'Include'} ${p.colour}`}
                            className={`flex h-5 w-5 flex-none items-center justify-center rounded border transition-colors ${
                              on
                                ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-white)]'
                                : 'border-[var(--border-mid)] bg-[var(--bg-white)]'
                            }`}
                          >
                            {on && <Check className="h-3 w-3" />}
                          </button>
                          {p.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={p.image}
                              alt=""
                              loading="lazy"
                              className="h-9 w-7 flex-none rounded object-cover"
                            />
                          ) : (
                            <span className="h-9 w-7 flex-none rounded bg-[var(--bg-muted)]" />
                          )}
                          <span className="min-w-0 flex-1">
                            {on ? (
                              <input
                                value={picked[p.handle]}
                                onChange={e => setPicked(prev => ({ ...prev, [p.handle]: e.target.value }))}
                                aria-label={`Colour label for ${p.title}`}
                                className="w-full rounded border border-[var(--border-soft)] bg-[var(--bg-white)] px-1.5 py-0.5 text-[12.5px] font-semibold text-[var(--text-primary)]"
                              />
                            ) : (
                              <span className="block truncate text-[12.5px] font-semibold text-[var(--text-tertiary)]">
                                {p.colour}
                              </span>
                            )}
                            <span className="mt-0.5 block truncate text-[10.5px] text-[var(--text-tertiary)]">
                              stock {p.totalInventory ?? '—'}
                            </span>
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </Step>

          <Step n={4} title="Price it" done={priceOk}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <input
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  placeholder="2500"
                  inputMode="decimal"
                  aria-label="Bundle price"
                  className={FIELD}
                />
                <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">What the shopper pays</span>
              </label>
              <label className="block">
                <input
                  value={compareAt}
                  onChange={e => setCompareAt(e.target.value)}
                  placeholder="3495"
                  inputMode="decimal"
                  aria-label="Compare at price"
                  className={FIELD}
                />
                <span className="mt-1 block text-[11.5px] text-[var(--text-tertiary)]">Optional strike-through</span>
              </label>
            </div>
          </Step>
        </div>

        {/* ── Summary ───────────────────────────────────────────── */}
        <aside className="border-t border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-4 lg:border-l lg:border-t-0 lg:p-5">
          <div className="lg:sticky lg:top-4">
            <div className="flex aspect-[4/5] w-full max-w-[150px] items-center justify-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-white)] lg:max-w-none">
              {choices.length > 0 ? (
                <div className="grid h-full w-full grid-cols-2 gap-px bg-[var(--border-soft)]">
                  {found
                    ?.filter(p => picked[p.handle] !== undefined)
                    .slice(0, 4)
                    .map(p =>
                      p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={p.handle} src={p.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <span key={p.handle} className="bg-[var(--bg-muted)]" />
                      ),
                    )}
                </div>
              ) : (
                <Package className="h-7 w-7 text-[var(--text-tertiary)]" />
              )}
            </div>

            <h4 className="mt-3 truncate text-[14px] font-semibold text-[var(--text-primary)]">
              {title.trim() || 'Untitled bundle'}
            </h4>

            <dl className="mt-3 space-y-1.5 text-[12.5px]">
              <Row label="Shopper picks" value={`${slotCount} items`} />
              <Row label="Colours offered" value={choices.length ? String(choices.length) : '—'} />
              <Row label="Price" value={money(price) ?? '—'} />
              {money(compareAt) && <Row label="Compare at" value={money(compareAt)!} strike />}
            </dl>

            <div className="mt-4 border-t border-[var(--border-soft)] pt-4">
              <Button onClick={submit} loading={saving} disabled={!ready} className="w-full">
                Create bundle
              </Button>
              <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--text-tertiary)]">
                {ready
                  ? 'Created as a draft. Set it up in the flyBundles app before publishing.'
                  : [!nameOk && 'a name', !choicesOk && 'at least two colours', !priceOk && 'a price']
                      .filter(Boolean)
                      .join(', ')
                      .replace(/, ([^,]*)$/, ' and $1')
                      .replace(/^./, c => `Still needs ${c}`)}
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

/** A numbered step. The tick is the only progress indicator anyone needs here. */
function Step({
  n,
  title,
  done,
  children,
}: {
  n: number
  title: string
  done?: boolean
  children: React.ReactNode
}) {
  return (
    <section className="flex gap-3 px-4 py-4 sm:px-5 sm:py-5">
      <span
        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full border text-[11.5px] font-bold transition-colors ${
          done
            ? 'border-[var(--success-bg)] bg-[var(--success-bg)] text-[var(--success-text)]'
            : 'border-[var(--border-mid)] bg-[var(--bg-white)] text-[var(--text-tertiary)]'
        }`}
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</h4>
        <div className="mt-2.5">{children}</div>
      </div>
    </section>
  )
}

function Row({ label, value, strike }: { label: string; value: string; strike?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-[var(--text-tertiary)]">{label}</dt>
      <dd className={`font-semibold tabular-nums text-[var(--text-primary)] ${strike ? 'line-through opacity-60' : ''}`}>
        {value}
      </dd>
    </div>
  )
}
