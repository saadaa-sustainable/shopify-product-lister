'use client'

import { useState } from 'react'
import { Ruler } from 'lucide-react'
import { Tabs } from '@/components/ui/Tabs'
import { inchesToCm } from '@/lib/size-charts'

/** Read-only preview. Unit changes never alter stored inch measurements. */
export function ChartPreview({ name, note, sizes, headers, cells }: {
  name: string; note: string; sizes: string[]; headers: string[]
  cells: Record<string, Record<string, string>>
}) {
  const [unit, setUnit] = useState<'IN' | 'CM'>('IN')
  const [selectedSize, setSelectedSize] = useState<string | null>(null)
  return (
    <section aria-label="Shopper preview" className="overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] shadow-[var(--shadow-sm)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] bg-[var(--bg-page-alt)] px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold"><Ruler size={18} aria-hidden /> Shopper preview</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">Unsaved edits included. Storefront styling may differ.</p>
        </div>
        <Tabs tabs={[{ id: 'IN', label: 'Inches' }, { id: 'CM', label: 'Centimetres' }]} active={unit} onChange={setUnit} />
      </div>
      <div className="p-5 sm:p-6">
        <p className="font-display text-xl font-semibold">{name.trim() || 'Your size chart'}</p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Choose a size to compare its measurements.</p>
        <div role="group" aria-label="Highlight a size" className="my-4 flex flex-wrap gap-2">
          {sizes.map(size => <button key={size} type="button" aria-pressed={selectedSize === size}
            onClick={() => setSelectedSize(selectedSize === size ? null : size)}
            className="min-h-[44px] min-w-[44px] rounded-lg border border-[var(--border-primary)] px-3 text-sm font-semibold transition-colors hover:bg-[var(--brand-tint)] aria-pressed:bg-[var(--brand-primary)] aria-pressed:text-[var(--primary-foreground)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]">{size}</button>)}
        </div>
        <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)]">
          <table className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">{name || 'Size chart'} measurements in {unit === 'IN' ? 'inches' : 'centimetres'}</caption>
            <thead className="bg-[var(--bg-page-alt)]"><tr>
              <th scope="col" className="px-4 py-3">Size</th>
              {headers.map(header => <th scope="col" key={header} className="whitespace-nowrap px-4 py-3 font-medium">{header} ({unit.toLowerCase()})</th>)}
            </tr></thead>
            <tbody>{sizes.map(size => <tr key={size} className={'border-t border-[var(--border-soft)] transition-colors ' + (selectedSize === size ? 'bg-[var(--brand-tint)]' : '')}>
              <th scope="row" className="px-4 py-3">{size}</th>
              {headers.map(header => {
                const value = cells[size]?.[header] ?? ''
                return <td key={header} className="whitespace-nowrap px-4 py-3 text-[var(--text-secondary)]">{value ? (unit === 'CM' ? inchesToCm(value) : value) : '—'}</td>
              })}
            </tr>)}</tbody>
          </table>
        </div>
        {!sizes.length && <p className="py-4 text-sm text-[var(--text-secondary)]">Add a size to see its preview.</p>}
        {note && <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">{note}</p>}
      </div>
    </section>
  )
}
