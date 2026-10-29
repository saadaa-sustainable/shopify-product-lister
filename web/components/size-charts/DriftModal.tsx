'use client'

import { Wrench, CheckCircle2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import type { DriftReport, Busy } from './model'

/** Products whose own copy of the table has fallen out of step with the published chart. */
export function DriftModal({ drift, busy, onResync, onClose }: { drift: DriftReport; busy: Busy; onResync: () => void; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={drift.kind === 'wrong-chart' ? `${drift.count} products on another chart` : drift.count ? `${drift.count} products out of step` : 'Everything is in sync'}>
      {drift.count === 0
        ? <p className="flex items-center gap-2 text-sm text-[var(--success-text)]"><CheckCircle2 className="h-4 w-4" /> Every product&rsquo;s copy matches its published chart.</p>
        : <>
            {drift.kind === 'wrong-chart'
              ? <p className="mb-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  These products match a chart&rsquo;s conditions but carry a different chart id — often an old Kiwi id that now
                  belongs to another chart. Re-apply never moves a product off the chart it carries, so open each one and pick
                  the right chart (Assign products on that chart), or clear its chart id first.
                </p>
              : <p className="mb-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  The product page renders from each product&rsquo;s own copy of the table. These have drifted from the published
                  chart — a hand-edit in Shopify, an interrupted publish, or a chart edited while a save was in flight.
                </p>}
            <div className="max-h-[45vh] space-y-1 overflow-y-auto pr-1">
              {drift.products.map(p => (
                <div key={p.id} className="rounded-xl border border-[var(--border-soft)] p-2.5">
                  <div className="text-[13px] font-medium text-[var(--text-primary)]">{p.adminUrl ? <a href={p.adminUrl} target="_blank" rel="noreferrer" className="hover:underline">{p.title}</a> : p.title}</div>
                  <div className="text-[11px] text-[var(--text-tertiary)]">chart {p.chartId} — {p.reason}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              {drift.kind !== 'wrong-chart' && <Button onClick={onResync} disabled={!!busy}>{busy === 'resync' ? <Spinner /> : <Wrench className="h-4 w-4" />} Re-sync all</Button>}
              <Button variant="secondary" onClick={onClose} disabled={!!busy}>Close</Button>
            </div>
          </>}
    </Modal>
  )
}
