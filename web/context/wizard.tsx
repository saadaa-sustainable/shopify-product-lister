'use client'

import { createContext, useContext, useReducer, ReactNode } from 'react'

export type ProductRow = Record<string, string>

export interface ValidationResult {
  row: number
  product: string
  issues: string[]
}

export interface MetafieldOutcome {
  namespace: string
  key: string
  status: 'ok' | 'skipped' | 'error' | 'pending'
  detail: string
}

export interface UploadOutcome {
  rowIndex: number
  productName: string
  status: 'success' | 'partial' | 'error' | 'skipped'
  shopifyId?: string
  handle?: string
  productError?: string
  metafields: MetafieldOutcome[]
  channelsPublished: number
  channelsErrors: string[]
  categorySet?: string
  categoryErrors: string[]
  /** Colour family (style-code tag) whose product_variants list was re-synced. */
  familySync?: { code: string; members: number; updated: number; error?: string }
}

interface WizardState {
  filename: string | null
  rows: ProductRow[]
  validation: ValidationResult[] | null
  uploadResults: UploadOutcome[] | null
  keptOutcomes: UploadOutcome[]
  generatedSkus: Record<number, Record<string, string>>
  /** Per-row PDP template, keyed by row index. Absent = the pre-launch default. */
  templateSuffixes: Record<number, string>
  sheetLogStatus: { kind: 'ok' | 'error' | 'skipped'; msg: string } | null
}

type Action =
  | { type: 'LOAD_FILE'; filename: string; rows: ProductRow[] }
  | { type: 'SET_VALIDATION'; results: ValidationResult[] }
  | { type: 'SET_UPLOAD_RESULTS'; results: UploadOutcome[] }
  | { type: 'SET_SHEET_LOG'; status: WizardState['sheetLogStatus'] }
  | { type: 'RETRY_FAILED' }
  | { type: 'SET_GENERATED_SKUS'; skus: Record<number, Record<string, string>> }
  | { type: 'EDIT_SKU'; rowIdx: number; size: string; sku: string }
  | { type: 'SET_TEMPLATE_SUFFIX'; rowIdx: number; suffix: string }
  | { type: 'REMOVE_ROWS'; rowIdxs: number[] }
  | { type: 'RESET' }

const initial: WizardState = {
  filename: null,
  rows: [],
  templateSuffixes: {},
  validation: null,
  uploadResults: null,
  keptOutcomes: [],
  generatedSkus: {},
  sheetLogStatus: null,
}

export function reducer(state: WizardState, action: Action): WizardState {
  switch (action.type) {
    case 'LOAD_FILE':
      return { ...initial, filename: action.filename, rows: action.rows }
    case 'SET_VALIDATION':
      return { ...state, validation: action.results, uploadResults: null }
    case 'SET_GENERATED_SKUS':
      return { ...state, generatedSkus: action.skus }
    case 'EDIT_SKU': {
      const prev = state.generatedSkus[action.rowIdx] ?? {}
      return {
        ...state,
        generatedSkus: {
          ...state.generatedSkus,
          [action.rowIdx]: { ...prev, [action.size]: action.sku },
        },
      }
    }
    case 'SET_TEMPLATE_SUFFIX':
      return {
        ...state,
        templateSuffixes: { ...state.templateSuffixes, [action.rowIdx]: action.suffix },
      }
    case 'SET_UPLOAD_RESULTS':
      return { ...state, uploadResults: action.results }
    case 'SET_SHEET_LOG':
      return { ...state, sheetLogStatus: action.status }
    case 'RETRY_FAILED': {
      const failed = (state.uploadResults ?? []).filter(o => o.status === 'error')
      const kept   = (state.uploadResults ?? []).filter(o => o.status !== 'error')
      const failedIndices = new Set(failed.map(o => o.rowIndex))
      const survivors = state.rows
        .map((_, i) => i)
        .filter(i => failedIndices.has(i + 2))
      const templateSuffixes: Record<number, string> = {}
      survivors.forEach((original, next) => {
        const suffix = state.templateSuffixes[original]
        if (suffix !== undefined) templateSuffixes[next] = suffix
      })
      return {
        ...state,
        templateSuffixes,
        rows: state.rows.filter((_, i) => failedIndices.has(i + 2)),
        validation: [],      // vacuously all-ok → currentStep() returns 3
        uploadResults: null,
        keptOutcomes: kept,
        sheetLogStatus: null,
      }
    }
    case 'REMOVE_ROWS': {
      // Drops the given rows (0-based) and closes the gaps in everything keyed by row index —
      // templateSuffixes / generatedSkus (keyed by rowIdx) and validation (keyed by sheet row = idx + 2).
      // Used by the duplicate check to skip rows that already exist in Shopify and upload the rest.
      const drop = new Set(action.rowIdxs)
      if (!drop.size) return state
      const survivors = state.rows.map((_, i) => i).filter(i => !drop.has(i))
      const nextIdx = new Map(survivors.map((original, next) => [original, next]))
      const templateSuffixes: Record<number, string> = {}
      const generatedSkus: WizardState['generatedSkus'] = {}
      survivors.forEach((original, next) => {
        const suffix = state.templateSuffixes[original]
        if (suffix !== undefined) templateSuffixes[next] = suffix
        const skus = state.generatedSkus[original]
        if (skus !== undefined) generatedSkus[next] = skus
      })
      const validation = state.validation === null ? null
        : state.validation
            .filter(r => nextIdx.has(r.row - 2))
            .map(r => ({ ...r, row: (nextIdx.get(r.row - 2) as number) + 2 }))
      return {
        ...state,
        rows: survivors.map(i => state.rows[i]),
        templateSuffixes,
        generatedSkus,
        validation,
        uploadResults: null,
      }
    }
    case 'RESET':
      return initial
    default:
      return state
  }
}

export function currentStep(state: WizardState): 1 | 2 | 3 | 4 {
  if (!state.filename) return 1
  if (state.uploadResults) return 4
  if (state.validation !== null) {
    if (state.validation.every(r => r.issues.length === 0)) return 3
    return 2
  }
  return 2
}

const Ctx = createContext<{ state: WizardState; dispatch: React.Dispatch<Action> } | null>(null)

export function WizardProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial)
  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>
}

export function useWizard() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useWizard must be inside WizardProvider')
  return ctx
}
