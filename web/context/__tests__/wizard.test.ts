import { currentStep } from '../wizard'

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
