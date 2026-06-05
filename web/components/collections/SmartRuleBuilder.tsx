'use client'

import {
  RULE_COLUMNS,
  RELATIONS_FOR_COLUMN,
  RELATION_LABELS,
  relationNeedsValue,
  type RuleInput,
  type RuleColumn,
} from '@/lib/collection-rules'

interface Props {
  matchAny: boolean
  rules: RuleInput[]
  onMatchAnyChange: (v: boolean) => void
  onRulesChange: (rules: RuleInput[]) => void
}

export default function SmartRuleBuilder({ matchAny, rules, onMatchAnyChange, onRulesChange }: Props) {
  function update(i: number, patch: Partial<RuleInput>) {
    const next = rules.map((r, idx) => {
      if (idx !== i) return r
      const merged = { ...r, ...patch }
      // If column changed, snap relation to the first valid relation for that column.
      if (patch.column && !RELATIONS_FOR_COLUMN[patch.column].includes(merged.relation)) {
        merged.relation = RELATIONS_FOR_COLUMN[patch.column][0]
      }
      return merged
    })
    onRulesChange(next)
  }
  function add() {
    onRulesChange([...rules, { column: 'TAG', relation: 'EQUALS', condition: '' }])
  }
  function remove(i: number) {
    onRulesChange(rules.filter((_, idx) => idx !== i))
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-sm" style={{ color: 'var(--text2)' }}>
        <span>Products must match</span>
        <select
          value={matchAny ? 'any' : 'all'}
          onChange={e => onMatchAnyChange(e.target.value === 'any')}
          className="px-2 py-1.5 rounded-lg border text-sm"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
        >
          <option value="all">all conditions</option>
          <option value="any">any condition</option>
        </select>
      </div>

      {rules.map((r, i) => {
        const relations = RELATIONS_FOR_COLUMN[r.column as RuleColumn]
        return (
          <div key={i} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <select value={r.column} onChange={e => update(i, { column: e.target.value as RuleColumn })} className="px-2 py-2 rounded-lg border text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}>
              {RULE_COLUMNS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <select value={r.relation} onChange={e => update(i, { relation: e.target.value as RuleInput['relation'] })} className="px-2 py-2 rounded-lg border text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}>
              {relations.map(rel => <option key={rel} value={rel}>{RELATION_LABELS[rel]}</option>)}
            </select>
            <input
              value={r.condition}
              onChange={e => update(i, { condition: e.target.value })}
              disabled={!relationNeedsValue(r.relation)}
              placeholder={relationNeedsValue(r.relation) ? 'Value…' : '—'}
              className="flex-1 px-3 py-2 rounded-lg border text-sm"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)', opacity: relationNeedsValue(r.relation) ? 1 : 0.5 }}
            />
            <button type="button" onClick={() => remove(i)} className="px-2 py-2 rounded-lg" style={{ color: 'var(--error)' }} title="Remove">×</button>
          </div>
        )
      })}

      <button type="button" onClick={add} className="text-sm font-medium" style={{ color: 'var(--accent)' }}>+ Add condition</button>
    </div>
  )
}
