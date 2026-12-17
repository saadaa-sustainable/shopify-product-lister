'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, ExternalLink, ImageOff, Loader2, X } from 'lucide-react'
import { sizeRank, type TagOverviewGroup } from '@/lib/master-hub'
import { fetchLiveInventory } from './api'

interface TagOverviewProps {
  label: string
  codeChip: string
  kindTitle: string
  groups: TagOverviewGroup[]
  loading?: boolean
  /** Hide for dimensions that are themselves gendered (master category). */
  genderToggle?: boolean
  onClose: () => void
}

/**
 * Tag-wise overview — every product CODE grouped under one taxonomy value
 * (e.g. Cotton → SDCP, SDCSP, …). Clicking a code card expands all its colour
 * cards inline just below; the external-link icon opens the representative
 * (highest-inventory) live product page.
 */
export function TagOverview({ label, codeChip, kindTitle, groups, loading = false, genderToggle = true, onClose }: TagOverviewProps) {
  // Gender from the style-code prefix: SD = Women, SM = Men, SU = Unisex.
  const [gender, setGender] = useState<'all' | 'women' | 'men' | 'unisex'>('all')
  const [expanded, setExpanded] = useState<string | null>(null)

  // Live SKU → qty for the expanded code, straight from Shopify (fallback:
  // the synced values already on the items).
  const [live, setLive] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!expanded) return
    let cancelled = false
    fetchLiveInventory(expanded).then(map => {
      if (!cancelled && Object.keys(map).length > 0) setLive(prev => ({ ...prev, ...map }))
    })
    return () => { cancelled = true }
  }, [expanded])
  const hasUnisex = useMemo(() => groups.some(g => g.code.startsWith('SU')), [groups])
  const visible = useMemo(() => {
    if (gender === 'women') return groups.filter(g => g.code.startsWith('SD'))
    if (gender === 'men') return groups.filter(g => g.code.startsWith('SM'))
    if (gender === 'unisex') return groups.filter(g => g.code.startsWith('SU'))
    return groups
  }, [groups, gender])

  // Explicit row chunking (matches the responsive column count) so an expanded
  // code's colours panel renders directly below ITS ROW — sibling cards stay put.
  const [cols, setCols] = useState(4)
  useEffect(() => {
    const md = window.matchMedia('(min-width: 768px)')
    const sm = window.matchMedia('(min-width: 640px)')
    const update = () => setCols(md.matches ? 4 : sm.matches ? 3 : 2)
    update()
    md.addEventListener('change', update)
    sm.addEventListener('change', update)
    return () => { md.removeEventListener('change', update); sm.removeEventListener('change', update) }
  }, [])

  const rows = useMemo(() => {
    const out: TagOverviewGroup[][] = []
    for (let i = 0; i < visible.length; i += cols) out.push(visible.slice(i, i + cols))
    return out
  }, [visible, cols])

  const price = (g: TagOverviewGroup) => {
    if (g.priceMin == null) return ''
    return g.priceMin === g.priceMax ? `₹${g.priceMin}` : `₹${g.priceMin}–${g.priceMax}`
  }

  return (
    <div
      data-modal-overlay
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--k-line-4)] px-5 py-4">
          <div>
            <p className="text-[15px] font-semibold text-[var(--k-ink)] leading-tight">
              {label} <span className="rounded-md bg-[var(--k-chip-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--k-brown)] align-middle">{codeChip}</span>
              <span className="font-normal text-[var(--k-mute-2)]"> · {kindTitle}</span>
            </p>
            <p className="text-[12px] text-[var(--k-mute-2)]">{visible.length} product code{visible.length === 1 ? '' : 's'} carry this tag — click a card to see its colours</p>
          </div>
          <div className="flex items-center gap-3">
            {genderToggle && (
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--k-line)] bg-[var(--k-paper)] p-0.5" role="group" aria-label="Gender filter">
              {([['all', 'All'], ['women', 'Women'], ['men', 'Men'], ...(hasUnisex ? [['unisex', 'Unisex']] : [])] as [typeof gender, string][]).map(([key, text]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setGender(key)}
                  aria-pressed={gender === key}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    gender === key ? 'bg-[var(--k-ink)] text-white' : 'text-[var(--k-mute-2)] hover:text-[var(--k-ink-3)]'
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
            )}
            <button type="button" onClick={onClose} className="text-[var(--k-mute-2)] hover:text-[var(--k-ink)] transition-colors" aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && (
            <p className="flex items-center justify-center gap-2 py-10 text-[12px] text-[var(--k-mute-2)]">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Loading mapped products…
            </p>
          )}
          <div className="flex flex-col gap-3">
            {rows.map((row, ri) => {
              const openInRow = row.find(g => g.code === expanded)
              return (
                <div key={ri} className="flex flex-col gap-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {row.map(g => {
                      const isOpen = expanded === g.code
                      return (
                        <button
                          key={g.code}
                          type="button"
                          onClick={() => setExpanded(isOpen ? null : g.code)}
                          className={`group block w-full rounded-[12px] border bg-white p-2 text-left transition-[color,background-color,border-color,box-shadow,opacity,transform] ${
                            isOpen ? 'border-[var(--k-sand)] shadow-[0_4px_16px_rgba(180,150,120,0.16)]' : 'border-[var(--k-line)] hover:border-[var(--k-sand)]/60'
                          }`}
                        >
                          <div className="aspect-[3/4] w-full overflow-hidden rounded-[10px] bg-[var(--k-side)] flex items-center justify-center">
                            {g.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={g.imageUrl} alt={g.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-200]" />
                            ) : (
                              <ImageOff size={22} className="text-[var(--k-mute-2)]" aria-hidden />
                            )}
                          </div>
                          <p className="mt-1.5 text-[12px] font-semibold text-[var(--k-ink)] flex items-center gap-1">
                            {g.code}
                            {isOpen ? <ChevronUp size={11} className="text-[var(--k-mute-2)]" aria-hidden /> : <ChevronDown size={11} className="text-[var(--k-mute-2)]" aria-hidden />}
                          </p>
                          <p className="text-[11px] text-[var(--k-ink-3)] leading-snug line-clamp-2">{g.title}</p>
                          <p className="text-[11px] text-[var(--k-mute-2)]">
                            {g.colors} colors · {g.variants} SKUs{price(g) ? ` · ${price(g)}` : ''}
                          </p>
                          {g.items.some(it => it.discontinued) && (
                            <p className="mt-0.5 text-[11px] font-semibold text-[var(--k-rust)]">
                              {g.items.every(it => it.discontinued) ? 'Discontinued' : `${g.items.filter(it => it.discontinued).length} of ${g.items.length} discontinued`}
                            </p>
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {/* Expanded: colours panel directly below the clicked card's row */}
                  {openInRow && (
                    <div className="rounded-[12px] border border-[var(--k-sand)]/50 bg-[var(--k-paper)] p-3">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--k-mute)]">{openInRow.code} — all colors ({openInRow.items.length})</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                        {openInRow.items.map(it => {
                          const sizes = [...it.sizes].sort((a, b) => sizeRank(a.size) - sizeRank(b.size))
                          const inner = (
                            <>
                              <div className="aspect-[3/4] w-full overflow-hidden rounded-[8px] bg-[var(--k-side)] flex items-center justify-center">
                                {it.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={it.imageUrl} alt={it.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-200]" />
                                ) : (
                                  <ImageOff size={18} className="text-[var(--k-mute-2)]" aria-hidden />
                                )}
                              </div>
                              <p className="mt-1.5 text-[11px] font-semibold text-[var(--k-ink)] leading-[1.4] line-clamp-2">{it.title}</p>
                              <p className="mt-0.5 text-[11px] text-[var(--k-mute-2)]">
                                {it.color ? `${it.color} · ` : ''}{it.price != null ? `₹${it.price}` : ''}
                                {it.productUrl && <ExternalLink size={8} className="ml-1 inline text-[var(--k-mute-2)]" aria-hidden />}
                              </p>
                              {it.discontinued && <p className="mt-0.5 text-[11px] font-semibold text-[var(--k-rust)]">Discontinued</p>}
                              {sizes.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1 border-t border-[var(--k-line-4)] pt-1.5">
                                  {sizes.map(s => {
                                    const q = live[s.sku] ?? s.qty
                                    const zero = q != null && q <= 0
                                    return (
                                      <span
                                        key={s.sku}
                                        title={`${s.size || 'One size'}: ${q ?? '—'} in stock`}
                                        className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-[1px] text-[9px] font-semibold leading-[1.4] cursor-default ${
                                          zero
                                            ? 'border-[var(--k-rust)]/30 bg-[var(--k-rust)]/8 text-[var(--k-rust)]'
                                            : 'border-[var(--k-line)] bg-[var(--k-paper)] text-[var(--k-mute)]'
                                        }`}
                                      >
                                        {s.size || '—'}
                                        <span className={`font-semibold tabular-nums ${zero ? 'text-[var(--k-rust)]' : 'text-[var(--k-ink-3)]'}`}>{q ?? '–'}</span>
                                      </span>
                                    )
                                  })}
                                </div>
                              )}
                            </>
                          )
                          return it.productUrl ? (
                            <a key={it.key} href={it.productUrl} target="_blank" rel="noreferrer" className="group block rounded-[10px] border border-[var(--k-line)] bg-white p-2 transition-[color,background-color,border-color,box-shadow,opacity,transform] hover:border-[var(--k-sand)]/60">
                              {inner}
                            </a>
                          ) : (
                            <div key={it.key} className="rounded-[10px] border border-[var(--k-line)] bg-white p-2 opacity-80">{inner}</div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {visible.length === 0 && !loading && (
            <p className="py-6 text-center text-[12px] text-[var(--k-mute-2)]">
              {groups.length === 0
                ? 'No product codes carry this tag yet — tag products in Shopify and let the DAM sync.'
                : 'No product codes for this gender filter.'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
