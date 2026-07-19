export type RuleColumn =
  | 'TAG' | 'TITLE' | 'TYPE' | 'VENDOR'
  | 'VARIANT_TITLE' | 'VARIANT_PRICE' | 'VARIANT_COMPARE_AT_PRICE'
  | 'VARIANT_WEIGHT' | 'VARIANT_INVENTORY'
  | 'IS_PRICE_REDUCED' | 'PRODUCT_TAXONOMY_NODE_ID'
  | 'PRODUCT_METAFIELD_DEFINITION' | 'VARIANT_METAFIELD_DEFINITION'

export type RuleRelation =
  | 'EQUALS' | 'NOT_EQUALS' | 'GREATER_THAN' | 'LESS_THAN'
  | 'STARTS_WITH' | 'ENDS_WITH' | 'CONTAINS' | 'NOT_CONTAINS'
  | 'IS_SET' | 'IS_NOT_SET'

export interface RuleInput {
  column: RuleColumn
  relation: RuleRelation
  condition: string
}

export type SmartPreviewRequest =
  | { filters: { field: 'tag'; operator: 'equals'; value: string }[]; matchAny: boolean }
  | { unavailable: string }

export const RULE_COLUMNS: { value: RuleColumn; label: string }[] = [
  { value: 'TAG', label: 'Product tag' },
  { value: 'TITLE', label: 'Product title' },
  { value: 'TYPE', label: 'Product type' },
  { value: 'VENDOR', label: 'Product vendor' },
  { value: 'VARIANT_TITLE', label: 'Variant title' },
  { value: 'VARIANT_PRICE', label: 'Variant price' },
  { value: 'VARIANT_COMPARE_AT_PRICE', label: 'Compare-at price' },
  { value: 'VARIANT_WEIGHT', label: 'Variant weight' },
  { value: 'VARIANT_INVENTORY', label: 'Variant inventory' },
  { value: 'IS_PRICE_REDUCED', label: 'Product price reduced' },
  { value: 'PRODUCT_TAXONOMY_NODE_ID', label: 'Product category' },
  { value: 'PRODUCT_METAFIELD_DEFINITION', label: 'Product metafield' },
  { value: 'VARIANT_METAFIELD_DEFINITION', label: 'Variant metafield' },
]

export const RELATION_LABELS: Record<RuleRelation, string> = {
  EQUALS: 'is equal to',
  NOT_EQUALS: 'is not equal to',
  GREATER_THAN: 'is greater than',
  LESS_THAN: 'is less than',
  STARTS_WITH: 'starts with',
  ENDS_WITH: 'ends with',
  CONTAINS: 'contains',
  NOT_CONTAINS: 'does not contain',
  IS_SET: 'is set',
  IS_NOT_SET: 'is not set',
}

const TEXT_RELATIONS: RuleRelation[] = [
  'EQUALS', 'NOT_EQUALS', 'STARTS_WITH', 'ENDS_WITH', 'CONTAINS', 'NOT_CONTAINS',
]
const NUM_RELATIONS: RuleRelation[] = ['EQUALS', 'NOT_EQUALS', 'GREATER_THAN', 'LESS_THAN']
const SET_RELATIONS: RuleRelation[] = ['EQUALS', 'NOT_EQUALS', 'IS_SET', 'IS_NOT_SET']

export const RELATIONS_FOR_COLUMN: Record<RuleColumn, RuleRelation[]> = {
  TAG: TEXT_RELATIONS,
  TITLE: TEXT_RELATIONS,
  TYPE: TEXT_RELATIONS,
  VENDOR: TEXT_RELATIONS,
  VARIANT_TITLE: TEXT_RELATIONS,
  VARIANT_PRICE: NUM_RELATIONS,
  VARIANT_COMPARE_AT_PRICE: NUM_RELATIONS,
  VARIANT_WEIGHT: NUM_RELATIONS,
  VARIANT_INVENTORY: NUM_RELATIONS,
  IS_PRICE_REDUCED: ['EQUALS', 'NOT_EQUALS'],
  PRODUCT_TAXONOMY_NODE_ID: ['EQUALS', 'NOT_EQUALS'],
  PRODUCT_METAFIELD_DEFINITION: SET_RELATIONS,
  VARIANT_METAFIELD_DEFINITION: SET_RELATIONS,
}

export function relationNeedsValue(rel: RuleRelation): boolean {
  return rel !== 'IS_SET' && rel !== 'IS_NOT_SET'
}

export function buildRuleSet(matchAny: boolean, rules: RuleInput[]) {
  return { appliedDisjunctively: matchAny, rules }
}

export function buildSmartPreviewRequest(matchAny: boolean, rules: RuleInput[]): SmartPreviewRequest {
  if (rules.some(rule => rule.column !== 'TAG' || rule.relation !== 'EQUALS')) {
    return { unavailable: 'Preview unavailable for this condition.' }
  }
  if (!rules.length || rules.some(rule => !rule.condition.trim())) {
    return { unavailable: 'Complete every condition to preview products.' }
  }
  return {
    filters: rules.map(rule => ({ field: 'tag', operator: 'equals', value: rule.condition.trim() })),
    matchAny,
  }
}

export function validateRules(rules: RuleInput[]): string | null {
  if (!rules.length) return 'Add at least one condition.'
  for (const r of rules) {
    if (relationNeedsValue(r.relation) && !r.condition.trim()) {
      return 'Every condition needs a value.'
    }
  }
  return null
}
