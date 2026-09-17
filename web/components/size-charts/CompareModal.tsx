'use client'

import { useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { orderSizes } from '@/lib/size-charts'
import type { ChartRow } from './model'
import { FIELD } from './model'

/** Two charts side by side, differing cells tinted — the way to keep a family (Airy Linen vs
 *  Cotton shorts) consistent without opening two tabs and reading numbers off each. */
export function CompareModal({ charts, current, onClose }: { charts: ChartRow[]; current: ChartRow; onClose: () => void }) {
  const others = charts.filter(c => c.id !== current.id && !c.deleted).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
  const [otherId, setOtherId] = useState(others[0]?.id ?? '')
  const other = others.find(c => c.id === otherId)

  const cell = (c: ChartRow | undefined, size: string, header: string) => c?.table?.rows?.[size]?.[header] ?? ''
  const sizes = orderSizes([...new Set([...current.sizes, ...(other?.sizes ?? [])])])
  const headers = [...new Set([...current.headers, ...(other?.headers ?? [])])]

  return (
    <Modal open onClose={onClose} title="Compare charts" width={860}>
      <label className="block">
        <span className="mb-1 block text-[12.5px] font-medium text-[var(--text-secondary)]">Compare {current.name || current.id} with</span>
        <select value={otherId} onChange={e => setOtherId(e.target.value)} className={FIELD}>
          {others.map(c => <option key={c.id} value={c.id}>{c.name || c.id}</option>)}
        </select>
      </label>

      {!other
        ? <p className="py-8 text-center text-sm text-[var(--text-tertiary)]">No other chart to compare with.</p>
        : <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border-soft)]">
            <table className="w-full text-[12.5px] tabular-nums">
              <thead className="bg-[var(--bg-page-alt)]">
                <tr>
                  <th rowSpan={2} className="px-2 py-2 text-left text-[10.5px] uppercase text-[var(--text-tertiary)]">Size</th>
                  {headers.map(h => <th key={h} colSpan={2} className="border-l border-[var(--border-soft)] px-2 py-1.5 text-[10.5px] uppercase text-[var(--text-tertiary)]">{h}</th>)}
                </tr>
                <tr>
                  {headers.flatMap(h => [
                    <th key={h + 'a'} className="border-l border-[var(--border-soft)] px-2 pb-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">{current.name || 'This chart'}</th>,
                    <th key={h + 'b'} className="px-2 pb-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">{other.name || other.id}</th>,
                  ])}
                </tr>
              </thead>
              <tbody>
                {sizes.map(s => (
                  <tr key={s} className="border-t border-[var(--border-soft)]">
                    <td className="px-2 py-1.5 font-semibold text-[var(--text-primary)]">{s}</td>
                    {headers.flatMap(h => {
                      const a = cell(current, s, h), b = cell(other, s, h)
                      const diff = a !== b
                      const cls = diff ? 'bg-[var(--warning-bg)] text-[var(--warning-text)] font-semibold' : 'text-[var(--text-secondary)]'
                      return [
                        <td key={h + 'a'} className={`border-l border-[var(--border-soft)] px-2 py-1.5 ${cls}`}>{a || '—'}</td>,
                        <td key={h + 'b'} className={`px-2 py-1.5 ${cls}`}>{b || '—'}</td>,
                      ]
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
    </Modal>
  )
}
