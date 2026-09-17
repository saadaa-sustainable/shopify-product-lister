'use client'

import { Plus, X, Copy, Users, Search } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { RuleValueInput } from './RuleValueInput'
import { RULE_LABELS, RULE_PLACEHOLDERS, type ChartRule, type RuleKind, type MatchMode } from '@/lib/size-charts'
import { type Matched, type Busy, CARD, CARD_HEAD, CARD_BODY, H_CARD, SUB, FIELD, TOOLBTN, plural } from './model'

interface Props {
  rules: ChartRule[]
  match: MatchMode
  matched: Matched | null
  blocked?: string
  matching: boolean
  busy: Busy
  onRules: (rules: ChartRule[]) => void
  onMatch: (m: MatchMode) => void
  onBrowse: (index: number) => void
  onShowMatched: () => void
  onApply: () => void
}

/** Who gets this chart. Conditions are the same shape Kiwi uses — kind + value, ANY or ALL —
 *  and the match count is live so you see what a rule catches before you commit to it. */
export function AssignmentPanel({ rules, match, matched, matching, busy, blocked, onRules, onMatch, onBrowse, onShowMatched, onApply }: Props) {
  const update = (i: number, patch: Partial<ChartRule>) => onRules(rules.map((r, j) => j === i ? { ...r, ...patch } : r))

  return (
    <section className={CARD}>
      <div className={CARD_HEAD}>
        <div className="min-w-0">
          <h2 className={H_CARD}>Assigned products</h2>
          <p className={SUB}>Products that match these conditions show this chart.</p>
        </div>
        <div className="inline-flex rounded-lg border border-[var(--border-primary)] bg-[var(--bg-page-alt)] p-0.5 text-[12px] font-semibold">
          {(['any', 'all'] as MatchMode[]).map(m => (
            <button key={m} type="button" onClick={() => onMatch(m)} aria-pressed={match === m}
              className={`rounded-md px-2.5 py-1 transition-colors ${match === m ? 'bg-[var(--bg-white)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}>
              {m === 'any' ? 'Match any' : 'Match all'}
            </button>
          ))}
        </div>
      </div>

      <div className={CARD_BODY}>
        <div className="space-y-2">
          {rules.map((r, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-page-alt)] p-2 sm:flex-row sm:items-start">
              <select aria-label={`Condition ${i + 1} type`} value={r.kind}
                onChange={e => update(i, { kind: e.target.value as RuleKind, value: '' })}
                className="min-h-[40px] w-full shrink-0 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-2.5 py-1.5 text-[13px] text-[var(--text-primary)] sm:w-[9.5rem]">
                {(Object.keys(RULE_LABELS) as RuleKind[]).map(k => <option key={k} value={k}>{RULE_LABELS[k]}</option>)}
              </select>
              {r.kind !== 'all'
                ? <div className="flex min-w-0 flex-1 items-start gap-1.5">
                    <RuleValueInput kind={r.kind} value={r.value} placeholder={RULE_PLACEHOLDERS[r.kind]}
                      className={FIELD + ' min-h-[40px]'} onChange={v => update(i, { value: v })} />
                    {(r.kind === 'collection' || r.kind === 'product') && (
                      <button type="button" onClick={() => onBrowse(i)} aria-label={`Browse ${r.kind === 'collection' ? 'collections' : 'products'}`} title="Browse"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--text-primary)]">
                        <Search className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                : <div className="flex-1 self-center text-[12.5px] text-[var(--text-secondary)]">Every active product in the shop.</div>}
              <button type="button" onClick={() => onRules(rules.filter((_, j) => j !== i))} aria-label={`Remove condition ${i + 1}`}
                className="flex h-10 w-10 shrink-0 items-center justify-center self-end rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--error-bg)] hover:text-[var(--error-text)] sm:self-start">
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
          {!rules.length && (
            <p className="rounded-xl border border-dashed border-[var(--border-mid)] p-4 text-center text-[13px] text-[var(--text-secondary)]">
              No conditions. Products can still be pointed at this chart by hand, but nothing will pick it up automatically.
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" className={TOOLBTN} onClick={() => onRules([...rules, { kind: 'tag', value: '' }])}>
            <Plus className="h-3.5 w-3.5" /> Add condition
          </Button>
          <span className="ml-auto text-[12.5px]">
            {matching
              ? <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]"><Spinner /> Matching…</span>
              : matched
                ? <button type="button" onClick={onShowMatched}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold text-[var(--text-link)] hover:bg-[var(--brand-tint)]">
                    <Users className="h-3.5 w-3.5" /> {plural(matched.count, 'product')} match
                  </button>
                : <span className="text-[var(--text-tertiary)]">Add a condition to preview the match</span>}
          </span>
        </div>

        {matched && matched.conflicts.length > 0 && (
          <div role="alert" className="mt-3 rounded-xl border border-[var(--error-text)]/40 bg-[var(--error-bg)] px-3.5 py-3 text-[12.5px] text-[var(--error-text)]">
            <p className="font-semibold">A product can only have one chart. {matched.conflicts.length === 1 ? 'This product is' : `These ${matched.conflicts.length} products are`} already on another chart:</p>
            <ul className="mt-1.5 space-y-0.5">
              {matched.conflicts.slice(0, 8).map(c => (
                <li key={c.id}>· {c.adminUrl ? <a href={c.adminUrl} target="_blank" rel="noreferrer" className="underline">{c.title}</a> : c.title} <span className="opacity-80">→ {c.chartName}</span></li>
              ))}
              {matched.conflicts.length > 8 && <li className="opacity-80">… and {matched.conflicts.length - 8} more</li>}
            </ul>
            <p className="mt-1.5 opacity-90">Publish and Apply stay off until the conditions no longer overlap.</p>
          </div>
        )}
        <div className="mt-4 border-t border-[var(--border-soft)] pt-4">
          <Button size="sm" className={TOOLBTN + ' w-full sm:w-auto'} onClick={onApply} disabled={!rules.length || !!busy || !!blocked} title={blocked}>
            {busy === 'apply' ? <Spinner /> : <Copy className="h-4 w-4" />} Apply to matched products
          </Button>
          <p className="mt-2.5 text-[11.5px] leading-relaxed text-[var(--text-tertiary)]">
            Points every matching product at this chart. Publish first — a product cannot use a chart that isn&rsquo;t live yet.
            New products are picked up by the nightly re-apply.
          </p>
        </div>
      </div>
    </section>
  )
}
