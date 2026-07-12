'use client'

import {
  RULE_COLUMNS,
  RELATIONS_FOR_COLUMN,
  RELATION_LABELS,
  relationNeedsValue,
  type RuleInput,
  type RuleColumn,
} from '@/lib/collection-rules'
import { Select } from '@/components/ui/Select'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

interface Props {
  matchAny: boolean
  rules: RuleInput[]
  onMatchAnyChange: (v: boolean) => void
  onRulesChange: (rules: RuleInput[]) => void
}

function RemoveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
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
      {/* Match mode selector */}
      <div className="grid gap-1.5 sm:grid-cols-[180px_minmax(0,240px)] sm:items-center text-sm" style={{ color: 'var(--text2)' }}>
        <label htmlFor="smart-match-mode">Products must match</label>
        <Select
          id="smart-match-mode"
          value={matchAny ? 'any' : 'all'}
          onChange={e => onMatchAnyChange(e.target.value === 'any')}
          className="w-full"
        >
          <option value="all">all conditions</option>
          <option value="any">any condition</option>
        </Select>
      </div>

      {/* Condition rows */}
      {rules.map((r, i) => {
        const relations = RELATIONS_FOR_COLUMN[r.column as RuleColumn]
        return (
          <div key={i} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto] gap-2 items-stretch sm:items-center">
            <Select
              value={r.column}
              onChange={e => update(i, { column: e.target.value as RuleColumn })}
              aria-label={`Rule ${i + 1} column`}
              className="min-w-0"
            >
              {RULE_COLUMNS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
            <Select
              value={r.relation}
              onChange={e => update(i, { relation: e.target.value as RuleInput['relation'] })}
              aria-label={`Rule ${i + 1} relation`}
              className="min-w-0"
            >
              {relations.map(rel => <option key={rel} value={rel}>{RELATION_LABELS[rel]}</option>)}
            </Select>
            <Input
              value={r.condition}
              onChange={e => update(i, { condition: e.target.value })}
              disabled={!relationNeedsValue(r.relation)}
              placeholder={relationNeedsValue(r.relation) ? 'Value…' : 'Not required'}
              aria-label={`Rule ${i + 1} value`}
              className="min-w-0"
              style={!relationNeedsValue(r.relation) ? { opacity: 0.5 } : undefined}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<RemoveIcon />}
              onClick={() => remove(i)}
              aria-label={`Remove rule ${i + 1}`}
              className="justify-self-start sm:justify-self-end"
              style={{ color: 'var(--error-text)', minWidth: 36 }}
            />
          </div>
        )
      })}

      <Button type="button" variant="ghost" size="sm" onClick={add} style={{ color: 'var(--text-link)' }}>
        + Add condition
      </Button>
    </div>
  )
}
