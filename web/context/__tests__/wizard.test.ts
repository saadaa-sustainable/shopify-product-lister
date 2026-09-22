import { currentStep, reducer } from '../wizard'

type State = Parameters<typeof currentStep>[0]

const base: State = {
  filename: null,
  rows: [],
  templateSuffixes: {},
  validation: null,
  uploadResults: null,
  keptOutcomes: [],
  generatedSkus: {},
  sheetLogStatus: null,
}

describe('wizard progression', () => {
  it.each([
    ['no file', base, 1],
    ['file loaded', { ...base, filename: 'products.xlsx' }, 2],
    ['validation issues', { ...base, filename: 'products.xlsx', validation: [{ row: 2, product: 'Tee', issues: ['Duplicate'] }] }, 2],
    ['validation clean', { ...base, filename: 'products.xlsx', validation: [{ row: 2, product: 'Tee', issues: [] }] }, 3],
    ['retry-ready empty validation', { ...base, filename: 'products.xlsx', validation: [] }, 3],
    ['results available', { ...base, filename: 'products.xlsx', validation: [], uploadResults: [] }, 4],
  ] as const)('%s resolves to step %s', (_label, state, expected) => {
    expect(currentStep(state as State)).toBe(expected)
  })
})

describe('REMOVE_ROWS', () => {
  it('drops the rows and closes every row-indexed gap', () => {
    const state: State = {
      ...base,
      filename: 'products.xlsx',
      rows: [{ product_name: 'A' }, { product_name: 'B' }, { product_name: 'C' }],
      templateSuffixes: { 0: 'pdp-v2', 2: 'minimal' },
      generatedSkus: { 1: { S: 'B_S' }, 2: { S: 'C_S' } },
      validation: [
        { row: 2, product: 'A', issues: [] },
        { row: 3, product: 'B', issues: [] },
        { row: 4, product: 'C', issues: [] },
      ],
    }
    const next = reducer(state, { type: 'REMOVE_ROWS', rowIdxs: [1] })
    expect(next.rows.map(r => r.product_name)).toEqual(['A', 'C'])
    expect(next.templateSuffixes).toEqual({ 0: 'pdp-v2', 1: 'minimal' })
    expect(next.generatedSkus).toEqual({ 1: { S: 'C_S' } })
    expect(next.validation).toEqual([
      { row: 2, product: 'A', issues: [] },
      { row: 3, product: 'C', issues: [] },
    ])
    expect(currentStep(next)).toBe(3)
  })
  it('is a no-op for an empty list', () => {
    const state: State = { ...base, rows: [{ product_name: 'A' }] }
    expect(reducer(state, { type: 'REMOVE_ROWS', rowIdxs: [] })).toBe(state)
  })
})
