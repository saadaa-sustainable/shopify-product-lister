'use client'

import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import type { BundleHistoryEntry } from '@/lib/bundle-history'
import type { BundleDraft } from '@/lib/bundle-workspace'

const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  hour12: true, timeZone: 'Asia/Kolkata',
})

function rows(draft: BundleDraft): [string, string][] {
  const common: [string, string][] = [
    ['Product name', draft.title], ['Selling price', `₹${draft.price}`],
    ['Compare-at price', draft.compareAtPrice ? `₹${draft.compareAtPrice}` : '—'],
    ['Items in bundle', String(draft.slotCount)],
  ]
  if (draft.source === 'combo_family') return [...common, ['Product family tag', draft.styleCode]]
  return [...common, ...draft.slots.map(slot => [
    `Item ${slot.index} colours`, slot.choices.map(c => `${c.color} (${c.handle})`).join(', ') || '—',
  ] as [string, string])]
}

function Snapshot({ title, draft, other }: { title: string; draft: BundleDraft; other: BundleDraft }) {
  const otherValues = new Map(rows(other))
  return <div className="min-w-0">
    <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">{title}</h3>
    <dl className="overflow-hidden rounded-lg border border-[var(--border-soft)] text-[12px]">
      {rows(draft).map(([label, value]) => <div key={label} className={`grid grid-cols-[115px_minmax(0,1fr)] gap-2 border-b border-[var(--border-soft)] p-2 last:border-b-0 ${otherValues.get(label) !== value ? 'bg-[var(--warning-bg)]' : ''}`}>
        <dt className="font-medium text-[var(--text-tertiary)]">{label}</dt><dd className="min-w-0 break-words text-[var(--text-primary)]">{value}</dd>
      </div>)}
    </dl>
  </div>
}

export function BundleHistoryModal({ entries, onClose }: { entries: BundleHistoryEntry[] | null; onClose: () => void }) {
  return <Modal open onClose={onClose} title="Bundle history" width={720}>
    {!entries && <div className="flex justify-center py-10"><Spinner /></div>}
    {entries?.length === 0 && <p className="text-sm text-[var(--text-secondary)]">No Lister edits recorded yet. History starts with next saved change.</p>}
    {entries && entries.length > 0 && <ol className="relative max-h-[65vh] space-y-4 overflow-y-auto pl-5 pr-1 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-[var(--border-soft)]">
      {entries.map((entry, index) => <li key={`${entry.at}-${index}`} className="relative">
        <span className="absolute -left-5 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg-white)] bg-[var(--brand-primary)]" />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="rounded-full bg-[var(--info-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--info-text)]">{entry.status === 'pending' ? 'Needs review' : entry.status === 'failed' ? 'Not saved' : entry.status === 'partial' || entry.partial ? 'Partially saved' : 'Saved'}</span>
          <span className="text-[13px] font-medium">{entry.by}</span>
          {entry.email && <span className="text-[11.5px] text-[var(--text-tertiary)]">{entry.email}</span>}
          <time dateTime={entry.at} className="ml-auto text-[11.5px] tabular-nums text-[var(--text-tertiary)]">{stamp(entry.at)} IST</time>
        </div>
        <p className="mt-1 text-[11.5px] text-[var(--text-tertiary)]">Product {entry.parentId.split('/').pop()}</p>
        {entry.status === 'pending' && <p className="mt-1 text-[12px] text-[var(--warning-text)]">Save outcome not verified. Check product in Shopify before retrying.</p>}
        <ul className="mt-1.5 space-y-0.5">{entry.changes.map((change, i) => <li key={i} className="text-[12.5px] text-[var(--text-secondary)]">· {change}</li>)}</ul>
        <details className="mt-2"><summary className="cursor-pointer text-[12px] font-medium text-[var(--text-link)]">Before and after</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2"><Snapshot title="Before" draft={entry.before} other={entry.after} /><Snapshot title={entry.status === 'pending' ? 'Requested' : 'After'} draft={entry.after} other={entry.before} /></div>
        </details>
      </li>)}
    </ol>}
  </Modal>
}
