'use client'

import { useState } from 'react'
import { Pencil, ShoppingBag } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { type Grid, cellOf } from '@/lib/size-chart-grid'
import { inchesToCm } from '@/lib/size-charts'
import { CARD, CARD_HEAD, H_CARD, SUB, TOOLBTN } from './model'

/* The chart exactly as saadaa.in renders it — the size chips under "YOUR WAIST SIZE:" and the
 * size-chart popup — so what you see here is what shoppers get after publish. Markup and numbers
 * mirror main-add-to-bag-button.liquid + pso-kiwi-main.js; keep them in step when the theme moves. */

const isLength = (h: string) => /\b(LENGTH|INSEAM)\b/i.test(h)

/** Same rule as the theme: bottoms lead with waist, women's tops with bust, men's with chest. */
function chipHeader(headers: string[]): string {
  const up = headers.map(h => h.toUpperCase())
  for (const rx of [/\bWAIST\b/, /\bBUST\b/, /\bCHEST\b/, /\bHIPS?\b/, /\b(LENGTH|INSEAM)\b/]) {
    const i = up.findIndex(h => rx.test(h)); if (i >= 0) return headers[i]
  }
  return headers[0] ?? ''
}
const chipLabel = (h: string) => /WAIST/i.test(h) ? 'YOUR WAIST SIZE:' : /BUST/i.test(h) ? 'YOUR BUST SIZE:' : /CHEST/i.test(h) ? 'YOUR CHEST SIZE:' : 'YOUR SIZE:'

const PEN = (
  <svg viewBox="0 0 512.002 512.002" className="h-[15px] w-[15px]" aria-hidden="true">
    <path fill="currentColor" d="M509.502 104.908L407.097 2.502c-3.337-3.337-8.73-3.337-12.067 0L2.502 395.03c-3.337 3.337-3.337 8.73 0 12.067l102.405 102.405c1.596 1.604 3.772 2.5 6.033 2.5s4.43-.896 6.033-2.5L509.5 116.975c1.604-1.596 2.5-3.772 2.5-6.033s-.894-4.43-2.498-6.034zM110.94 491.402l-90.338-90.338 380.46-380.46L491.4 110.94 110.94 491.4zm298.7-414.605c-14.115 0-25.6 11.486-25.6 25.6s11.486 25.6 25.6 25.6 25.6-11.486 25.6-25.6-11.486-25.6-25.6-25.6zm0 34.135c-4.7 0-8.534-3.832-8.534-8.534s3.823-8.534 8.534-8.534 8.534 3.832 8.534 8.534-3.823 8.534-8.534 8.534z" />
  </svg>
)

function Chips({ grid, onOpenChart }: { grid: Grid; onOpenChart: () => void }) {
  const { sizes, headers } = grid
  const h = chipHeader(headers)
  const [sel, setSel] = useState(0)
  return (
    <div className="mx-auto max-w-[560px] font-[Helvetica,Arial,sans-serif] text-[#111]">
      <div className="flex items-center justify-between">
        <span className="text-[15px] font-semibold uppercase tracking-[0.02em]">{chipLabel(h)}</span>
        <button type="button" onClick={onOpenChart} className="inline-flex items-center gap-1.5 text-[13px] uppercase underline underline-offset-2">{PEN} Size chart</button>
      </div>
      <div className="mt-4 grid gap-2.5" style={{ gridTemplateColumns: `repeat(${Math.min(6, Math.max(sizes.length, 1))}, minmax(0, 1fr))` }}>
        {sizes.map((sz, i) => (
          <button key={sz} type="button" onClick={() => setSel(i)}
            className={`grid justify-items-center gap-1.5 border bg-white px-0 py-1.5 leading-[1.15] ${i === sel ? 'border-2 border-[#111] shadow-[inset_0_0_0_1px_#111]' : 'border-[#111]'}`}>
            <span className="text-[12.5px] font-semibold uppercase tracking-[0.2px]">{sz}</span>
            <span className="min-h-[1.15em] whitespace-nowrap text-[11.5px] opacity-95">{cellOf(grid, sz, h)}</span>
          </button>
        ))}
      </div>
      <div className="mt-5 flex h-[52px] items-center justify-center gap-3 rounded-full bg-[#111] text-[15px] font-semibold uppercase tracking-[0.12em] text-white"><ShoppingBag className="h-4 w-4" /> Add to bag</div>
    </div>
  )
}

function Popup({ grid, name, note }: { grid: Grid; name: string; note: string }) {
  const { sizes, headers } = grid
  const [unit, setUnit] = useState<'IN' | 'CM'>('IN')
  const [sel, setSel] = useState(0)
  const show = (v: string) => unit === 'CM' ? inchesToCm(v) : v
  return (
    <div className="mx-auto max-w-[560px] rounded-[10px] border border-[#e5e5e5] bg-white font-[Helvetica,Arial,sans-serif] text-[#111] shadow-[0_10px_40px_rgba(0,0,0,0.18)]">
      <div className="relative border-b border-[#ddd] px-[18px] pb-2.5 pt-4 text-center">
        <div className="text-[13px] font-semibold leading-[1.25]">{name || 'Product name'}</div>
        <div className="mt-1 text-[14px] text-[#555]">Size Charts</div>
        <span className="absolute right-2 top-1 text-[23px] leading-none text-[#111]" aria-hidden="true">×</span>
      </div>
      <div className="px-4 py-2.5">
        <div className="mb-2.5 text-center">
          <span className="inline-flex rounded-[20px] bg-[#f2f4f7] p-[4px]">
            {(['IN', 'CM'] as const).map(u => (
              <button key={u} type="button" onClick={() => setUnit(u)} className={`rounded-[18px] px-4 py-1 text-[10px] font-semibold ${unit === u ? 'bg-[#111] text-white' : 'text-[#555]'}`}>{u === 'IN' ? 'INCH' : 'CM'}</button>
            ))}
          </span>
        </div>
        <div className="overflow-auto rounded-[2px]">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                <th className="w-[30px] border border-[#888188] bg-[#fafafa] p-1" />
                <th className="border border-[#888188] bg-[#fafafa] p-1 font-semibold text-[#1155cc]">SELECT SIZE</th>
                {headers.map(h => <th key={h} className="whitespace-nowrap border border-[#888188] bg-[#fafafa] p-1 font-semibold uppercase">{isLength(h) ? 'GARMENT LENGTH' : `IF YOUR ${h.toUpperCase()} IS`}</th>)}
              </tr>
            </thead>
            <tbody>
              {sizes.map((sz, i) => (
                <tr key={sz} onClick={() => setSel(i)} className={`cursor-pointer ${i === sel ? 'outline outline-2 -outline-offset-2 outline-[#111]' : ''}`}>
                  <td className="border border-[#888188] p-1 text-center"><span className={`inline-block h-3.5 w-3.5 rounded-full border border-[#555] align-middle ${i === sel ? 'bg-[#111] shadow-[inset_0_0_0_2px_#fff]' : ''}`} /></td>
                  <td className="border border-[#888188] p-1 text-center font-semibold text-[#1155cc]">{sz}</td>
                  {headers.map(h => <td key={h} className="whitespace-nowrap border border-[#888188] p-1 text-center">{show(cellOf(grid, sz, h)) || '—'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {note && <div className="mt-2.5 text-[10px] font-semibold text-[red]">{note}</div>}
      </div>
      <div className="px-4 pb-4">
        <div className="rounded-full bg-[#111] py-2 text-center text-[15px] font-semibold uppercase tracking-[1px] text-white">Add to bag</div>
      </div>
    </div>
  )
}

export function LayoutPreview({ grid, name, note, onEdit }: { grid: Grid; name: string; note: string; onEdit: () => void }) {
  const [view, setView] = useState<'chips' | 'popup'>('chips')
  const TAB = 'rounded-full px-3 py-1 text-[12px] font-semibold transition-colors'
  return (
    <section className={CARD}>
      <div className={CARD_HEAD}>
        <div className="min-w-0">
          <h2 className={H_CARD}>Size chart</h2>
          <p className={SUB}>{grid.sizes.length} sizes · {grid.headers.length} measurements · as shoppers see it on the product page</p>
        </div>
        <Button size="sm" variant="secondary" className={TOOLBTN} onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> Edit table</Button>
      </div>
      <div className="flex items-center gap-1 border-b border-[var(--border-soft)] px-3 py-2 sm:px-4">
        <button type="button" onClick={() => setView('chips')} className={`${TAB} ${view === 'chips' ? 'bg-[var(--text-primary)] text-[var(--bg-white)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]'}`}>On the product page</button>
        <button type="button" onClick={() => setView('popup')} className={`${TAB} ${view === 'popup' ? 'bg-[var(--text-primary)] text-[var(--bg-white)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-page-alt)]'}`}>Size chart popup</button>
      </div>
      <div className="bg-[#f6f6f6] p-4 sm:p-6">
        {!grid.sizes.length
          ? <p className="py-8 text-center text-[13px] text-[var(--text-tertiary)]">No sizes yet — select Edit table.</p>
          : view === 'chips' ? <Chips grid={grid} onOpenChart={() => setView('popup')} /> : <Popup grid={grid} name={name} note={note} />}
      </div>
    </section>
  )
}
