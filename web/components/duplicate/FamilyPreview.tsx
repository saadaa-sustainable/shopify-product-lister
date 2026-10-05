'use client'

import { AlertTriangle } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { Glyph, IdChip, Panel, Status } from '@/components/kit'
import type { FamilyGroup } from '@/app/api/shopify/color-family/route'

interface Props {
  families: FamilyGroup[]
  loading: boolean
  /** Colour names typed into the launch form, lower-cased. */
  pendingColors: string[]
  sourceIds: Set<string>
  /** Family code (tag prefix) of the selection, for the header chip. */
  code?: string | null
}

/** What the selected products' families already carry: every colour live today as a photo
 *  card, plus a dashed card per colour about to launch. Names the single source each family
 *  duplicates from, so a colour is not launched twice. */
export function FamilyPreview({ families, loading, pendingColors, sourceIds, code }: Props) {
  if (!loading && !families.length) return null

  return (
    <div id="family" className="flex scroll-mt-16 flex-col gap-4">
      {loading && !families.length && (
        <Panel glyph="swatch" title="Reading the family…" actions={<Spinner size={14} label="Loading families" />} />
      )}
      {families.map(f => {
        const source = f.members.find(m => m.id === f.key)
        const existing = f.members.map(m => (m.colorName || '').trim().toLowerCase()).filter(Boolean)
        const fresh = pendingColors.filter(c => c && !existing.includes(c))
        return (
          <Panel key={f.key} glyph="swatch"
            title={source?.title ?? f.members[0]?.title ?? 'Colour family'}
            sub={<span className="inline-flex flex-wrap items-center gap-1.5">
              {code && <IdChip>{code}</IdChip>}
              {f.members.length} colour{f.members.length === 1 ? '' : 's'} live today
              {source?.colorName && <> · copies from {source.colorName}</>}
            </span>}
            actions={loading ? <Spinner size={14} label="Loading families" /> : undefined}>
            {f.requested.length > 1 && (
              <p className="mb-3 mt-0 rounded-[12px] px-3 py-2 text-[12.5px]" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
                {f.requested.length - 1} other selection{f.requested.length === 2 ? '' : 's'} in this family will be skipped — one source per family.
              </p>
            )}
            <div className="grid grid-cols-2 gap-[10px] sm:grid-cols-[repeat(auto-fill,minmax(140px,1fr))]">
              {f.members.map(m => {
                const clash = !!m.colorName && pendingColors.includes(m.colorName.trim().toLowerCase())
                return (
                  <div key={m.id} title={`${m.title} · ${m.status}`} className="flex min-w-0 flex-col gap-1.5">
                    <span className={`block aspect-[3/4] overflow-hidden rounded-[14px] border bg-[var(--k-chip-bg)] ${clash ? 'border-[var(--k-rust)] ring-2 ring-[color-mix(in_srgb,var(--k-rust)_30%,transparent)]' : sourceIds.has(m.id) ? 'border-[var(--k-y-line)] ring-2 ring-[var(--k-halo)]' : 'border-[var(--k-line-2)]'}`}>
                      {m.image && <img src={m.image} alt={m.colorName ?? m.title} loading="lazy" className="h-full w-full object-contain" />}
                    </span>
                    <span className="flex items-center gap-1.5 text-[13px] font-bold">
                      <span className="inline-block h-2.5 w-2.5 flex-none rounded-full shadow-[inset_0_0_0_1px_rgba(22,21,19,.25)]" style={{ background: m.colorValue ?? 'var(--k-line)' }} />
                      {m.colorName || m.title}
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <Status tone={m.status === 'ACTIVE' ? 'ok' : m.status === 'DRAFT' ? 'warn' : 'muted'}>{m.status === 'ACTIVE' ? 'Live' : m.status.toLowerCase()}</Status>
                      {sourceIds.has(m.id) && <span className="text-[11px] font-bold text-[var(--k-brown)]">source</span>}
                      {clash && <span className="text-[11px] font-bold text-[var(--k-rust)]">already exists</span>}
                    </span>
                  </div>
                )
              })}
              {(fresh.length ? fresh : ['']).map((c, i) => (
                <div key={`new-${i}`} className="flex min-w-0 flex-col gap-1.5">
                  <span className="flex aspect-[3/4] items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-[var(--k-line-hover)] bg-[radial-gradient(120%_140%_at_50%_0%,var(--k-cream-3),var(--k-cream-4)_70%)]">
                    <Glyph kind="spark" size={34} />
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold capitalize">
                    <span className="inline-block h-2.5 w-2.5 flex-none rounded-full border-[1.5px] border-dashed border-[var(--k-sand)]" />
                    {c || 'New colour'}
                  </span>
                  <Status tone="warn">To launch</Status>
                </div>
              ))}
            </div>
            {existing.some(c => pendingColors.includes(c)) && (
              <p className="mb-0 mt-3 flex items-center gap-1.5 text-xs" style={{ color: 'var(--error-text)' }}>
                <AlertTriangle className="h-3.5 w-3.5" /> A colour you are about to launch already exists in this family.
              </p>
            )}
          </Panel>
        )
      })}
    </div>
  )
}
