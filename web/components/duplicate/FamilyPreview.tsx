'use client'

import { Users, AlertTriangle, Check } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import type { FamilyGroup } from '@/app/api/shopify/color-family/route'

const STATUS_TONE: Record<string, string> = {
  ACTIVE: 'var(--success-text)',
  DRAFT: 'var(--warning-text)',
}

interface Props {
  families: FamilyGroup[]
  loading: boolean
  /** Colour names typed into the launch form, lower-cased. */
  pendingColors: string[]
  sourceIds: Set<string>
}

/** What the selected products' families already carry. Shows the colours that exist so a
 *  colour is not launched twice, and names the single source each family will duplicate from. */
export function FamilyPreview({ families, loading, pendingColors, sourceIds }: Props) {
  if (!loading && !families.length) return null

  return (
    <section className="solid-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          <Users className="w-4 h-4" /> Colour famil{families.length === 1 ? 'y' : 'ies'} selected
        </h3>
        {loading && <Spinner size={14} label="Loading families" />}
      </div>

      <div className="space-y-3">
        {families.map(f => {
          const source = f.members.find(m => m.id === f.key)
          const existing = f.members.map(m => (m.colorName || '').trim().toLowerCase()).filter(Boolean)
          return (
            <div key={f.key} className="rounded-xl border p-3" style={{ borderColor: 'var(--border-soft)' }}>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  {f.members.length} colour{f.members.length === 1 ? '' : 's'} live today
                </span>
                {source && (
                  <span className="inline-flex items-center gap-1 text-[11px] rounded-full px-2 py-0.5" style={{ background: 'var(--brand-tint)', color: 'var(--text-link)' }}>
                    <Check className="w-3 h-3" /> duplicating from {source.title}
                  </span>
                )}
                {f.requested.length > 1 && (
                  <span className="text-[11px] rounded-full px-2 py-0.5" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
                    {f.requested.length - 1} other selection{f.requested.length === 2 ? '' : 's'} in this family will be skipped
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {f.members.map(m => {
                  const clash = m.colorName && pendingColors.includes(m.colorName.trim().toLowerCase())
                  return (
                    <span key={m.id} title={`${m.title} · ${m.status}`}
                      className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px]"
                      style={{ borderColor: clash ? 'var(--error-text)' : 'var(--border-soft)', background: clash ? 'var(--error-bg)' : 'transparent' }}>
                      <span className="w-3.5 h-3.5 rounded-full border" style={{ background: m.colorValue ?? 'var(--bg-muted)', borderColor: 'var(--border-strong)' }} />
                      <b style={{ color: 'var(--text-primary)' }}>{m.colorName || m.title}</b>
                      <span style={{ color: STATUS_TONE[m.status] ?? 'var(--text-tertiary)' }}>{m.status === 'ACTIVE' ? 'live' : m.status.toLowerCase()}</span>
                      {sourceIds.has(m.id) && <Check className="w-3 h-3" style={{ color: 'var(--text-link)' }} />}
                    </span>
                  )
                })}
              </div>

              {existing.some(c => pendingColors.includes(c)) && (
                <p className="mt-2 flex items-center gap-1.5 text-xs" style={{ color: 'var(--error-text)' }}>
                  <AlertTriangle className="w-3.5 h-3.5" /> A colour you are about to launch already exists in this family.
                </p>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
