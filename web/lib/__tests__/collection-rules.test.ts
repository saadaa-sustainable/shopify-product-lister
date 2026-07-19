import {
  RULE_COLUMNS,
  RELATIONS_FOR_COLUMN,
  relationNeedsValue,
  buildRuleSet,
  buildSmartPreviewRequest,
  validateRules,
  type RuleInput,
} from '../collection-rules'

describe('rule metadata', () => {
  it('every column has at least one relation', () => {
    for (const col of RULE_COLUMNS) {
      expect(RELATIONS_FOR_COLUMN[col.value].length).toBeGreaterThan(0)
    }
  })
  it('text columns offer CONTAINS, numeric columns offer GREATER_THAN', () => {
    expect(RELATIONS_FOR_COLUMN.TAG).toContain('CONTAINS')
    expect(RELATIONS_FOR_COLUMN.VARIANT_PRICE).toContain('GREATER_THAN')
  })
})

describe('relationNeedsValue', () => {
  it('false for IS_SET / IS_NOT_SET, true otherwise', () => {
    expect(relationNeedsValue('IS_SET')).toBe(false)
    expect(relationNeedsValue('IS_NOT_SET')).toBe(false)
    expect(relationNeedsValue('EQUALS')).toBe(true)
  })
})

describe('buildRuleSet', () => {
  it('maps matchAny to appliedDisjunctively and keeps rules', () => {
    const rules: RuleInput[] = [{ column: 'TAG', relation: 'EQUALS', condition: 'SDCS' }]
    expect(buildRuleSet(true, rules)).toEqual({ appliedDisjunctively: true, rules })
    expect(buildRuleSet(false, rules).appliedDisjunctively).toBe(false)
  })
})

describe('buildSmartPreviewRequest', () => {
  it('maps TAG/EQUALS rules and preserves all/any matching', () => {
    const rules: RuleInput[] = [
      { column: 'TAG', relation: 'EQUALS', condition: 'SMCP' },
      { column: 'TAG', relation: 'EQUALS', condition: 'Core range' },
    ]
    const filters = [
      { field: 'tag', operator: 'equals', value: 'SMCP' },
      { field: 'tag', operator: 'equals', value: 'Core range' },
    ]

    expect(buildSmartPreviewRequest(false, rules)).toEqual({ filters, matchAny: false })
    expect(buildSmartPreviewRequest(true, rules)).toEqual({ filters, matchAny: true })
  })

  it('returns an explicit unavailable state for incomplete or unsupported rules', () => {
    expect(buildSmartPreviewRequest(false, [
      { column: 'TAG', relation: 'EQUALS', condition: '  ' },
    ])).toEqual({ unavailable: 'Complete every condition to preview products.' })

    expect(buildSmartPreviewRequest(false, [
      { column: 'TITLE', relation: 'EQUALS', condition: 'Cotton pant' },
    ])).toEqual({ unavailable: 'Preview unavailable for this condition.' })

    expect(buildSmartPreviewRequest(false, [
      { column: 'PRODUCT_METAFIELD_DEFINITION', relation: 'IS_SET', condition: '' },
    ])).toEqual({ unavailable: 'Preview unavailable for this condition.' })
  })
})

describe('validateRules', () => {
  it('rejects empty rule list', () => {
    expect(validateRules([])).toMatch(/at least one/i)
  })
  it('rejects a value-requiring rule with empty condition', () => {
    expect(validateRules([{ column: 'TAG', relation: 'EQUALS', condition: '' }])).toMatch(/value/i)
  })
  it('accepts IS_SET with empty condition', () => {
    expect(validateRules([{ column: 'TAG', relation: 'IS_SET', condition: '' }])).toBeNull()
  })
  it('accepts a valid rule', () => {
    expect(validateRules([{ column: 'TAG', relation: 'EQUALS', condition: 'SDCS' }])).toBeNull()
  })
})
