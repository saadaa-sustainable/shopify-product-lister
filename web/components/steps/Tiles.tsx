/** Kit count tiles (spec: Valid / Issues / Already in Shopify / Total). 2-up on phones. */
export type TileTone = 'ok' | 'warn' | 'bad'

const TONE: Record<TileTone, { box: string; color: string }> = {
  ok: { box: 'bg-[var(--k-cream-3)] border-[color-mix(in_srgb,var(--k-y-line)_45%,var(--k-line-2))]', color: 'var(--k-green)' },
  warn: { box: 'bg-[var(--k-cream-3)] border-[var(--k-line-2)]', color: 'var(--k-brown)' },
  bad: { box: 'bg-[color-mix(in_srgb,var(--k-rust)_8%,var(--k-paper))] border-[color-mix(in_srgb,var(--k-rust)_30%,transparent)]', color: 'var(--k-rust)' },
}

export function Tiles({ items, className = '' }: { items: { label: string; value: number; tone?: TileTone }[]; className?: string }) {
  return (
    <div className={`grid grid-cols-2 gap-[10px] sm:grid-cols-4 ${className}`}>
      {items.map(t => (
        <div key={t.label} className={`flex flex-col gap-1 rounded-[16px] border px-4 py-[14px] ${t.tone ? TONE[t.tone].box : 'border-[var(--k-line-2)] bg-[var(--k-paper)]'}`}>
          <span className="k-cap">{t.label}</span>
          <b className="text-[24px] font-extrabold leading-none tabular-nums" style={t.tone ? { color: TONE[t.tone].color } : undefined}>{t.value}</b>
        </div>
      ))}
    </div>
  )
}
