'use client'

import { useMemo } from 'react'
import { AlertTriangle, ExternalLink } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { CHIP, EYEBROW, TONE } from '@/lib/ui-chrome'
import { offerFor, type Bundle, type BundleProduct } from '@/lib/bundles'

const STORE_ADMIN = 'https://admin.shopify.com/store/saadaa-design'

/**
 * What a bundle actually contains: the product that sells it, then each slot's
 * colour choices resolved to live products. A handle matching no product is the
 * finding worth surfacing, so it gets a chip rather than a silent blank.
 */
export function BundleDetail({
  bundle,
  products,
  loading,
}: {
  bundle: Bundle
  products?: BundleProduct[]
  loading: boolean
}) {
  const byHandle = useMemo(() => new Map((products ?? []).map(p => [p.handle, p])), [products])
  const missing = (products ?? []).filter(p => p.missing).length

  return (
    <div className="space-y-5">
      {/* Who sells it */}
      <section>
        <h4 className={EYEBROW}>Sold by</h4>
        {bundle.parents.length === 0 ? (
          <p className="mt-2 rounded-lg bg-[var(--error-bg)] px-3 py-2 text-[13px] text-[var(--error-text)]">
            No product uses this combo on a Pick Any template, so nothing on the site sells it.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {bundle.parents.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <a
                  href={`${STORE_ADMIN}/products/${p.id.split('/').pop()}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--text-primary)] underline-offset-2 hover:underline"
                >
                  {p.title}
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </a>
                <span className={`${CHIP} ${p.status === 'ACTIVE' ? TONE.success : TONE.neutral}`}>{p.status}</span>
                <OfferChip parent={p} source={bundle.source} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* What's in it */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h4 className={EYEBROW}>
            {bundle.slotCount} slots · {bundle.source === 'combo_family' ? `dynamic colours from ${bundle.styleCode || 'missing style code'}` : `${bundle.handles.length} colours`}
          </h4>
          {missing > 0 && (
            <span className={`${CHIP} ${TONE.error}`}>
              <AlertTriangle className="h-3 w-3" />
              {missing} dead {missing === 1 ? 'handle' : 'handles'}
            </span>
          )}
        </div>

        {bundle.source === 'combo_family' ? (
          <p className="mt-3 text-[13px] text-[var(--text-secondary)]">
            Current colours load from active products tagged {bundle.styleCode || 'with the configured style code'} on the storefront.
          </p>
        ) : loading ? (
          <div className="py-8">
            <Spinner />
          </div>
        ) : (
          <div className="mt-3 space-y-4">
            {bundle.slots.map(slot => (
              <div key={slot.index}>
                <div className="mb-2 text-[11.5px] font-medium text-[var(--text-secondary)]">
                  Slot {slot.index}
                </div>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {slot.choices.map(choice => {
                    const p = byHandle.get(choice.handle)
                    return (
                      <li
                        key={`${slot.index}-${choice.handle}`}
                        className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 ${
                          p?.missing
                            ? 'border-[var(--error-bg)] bg-[var(--error-bg)]'
                            : 'border-[var(--border-soft)] bg-[var(--bg-page-alt)]'
                        }`}
                      >
                        {p?.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.image}
                            alt=""
                            loading="lazy"
                            className="h-11 w-8 flex-none rounded object-cover"
                          />
                        ) : (
                          <span className="h-11 w-8 flex-none rounded bg-[var(--bg-muted)]" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-[var(--text-primary)]">
                            {choice.color || '—'}
                          </span>
                          <span className="block truncate text-[11px] text-[var(--text-tertiary)]">
                            {p?.missing
                              ? 'this handle matches no product'
                              : p
                                ? `${(p.status ?? 'unknown').toLowerCase()} · stock ${p.totalInventory ?? '—'}`
                                : choice.handle}
                          </span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

/**
 * Says where the offer id came from. Reading only `custom.fly_offer_id` labelled
 * 58 working bundles "Add to Cart will refuse", because theirs live in the
 * theme's hardcoded map instead.
 */
function OfferChip({ parent, source }: { parent: Bundle['parents'][number]; source: Bundle['source'] }) {
  if (source === 'combo_family') {
    return <span className={`${CHIP} ${TONE.neutral}`}>Direct add-to-cart · no offer ID needed</span>
  }
  const offer = offerFor(parent)
  if (offer.source === 'none') {
    return <span className={`${CHIP} ${TONE.warning}`}>No offer ID — Add to Cart will refuse</span>
  }
  return (
    <span className={`${CHIP} ${TONE.neutral}`} title={offer.source === 'theme' ? 'From the theme\u2019s offerIdMap' : 'From custom.fly_offer_id'}>
      {offer.id}
      <span className="text-[var(--text-tertiary)]">{offer.source === 'theme' ? 'theme' : 'metafield'}</span>
    </span>
  )
}
