import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const useWizard = jest.fn(() => ({ state: {}, dispatch: jest.fn() }))
const currentStep = jest.fn(() => 1)

jest.mock('@/context/wizard', () => ({ useWizard, currentStep }))
jest.mock('@/components/steps/StepUpload', () => () => React.createElement('section', { 'data-step': '1' }))
jest.mock('next/dynamic', () => (loader: () => Promise<unknown>) => {
  const source = loader.toString()
  // UploadHistory is not a wizard step — it renders below the stack at every step.
  if (source.includes('UploadHistory')) return () => React.createElement('section', { 'data-history': 'true' })
  const step = source.includes('StepValidate') ? '2' : source.includes('StepUploadShopify') ? '3' : '4'
  return () => React.createElement('section', { 'data-step': step })
})

import DashboardPage from '../page'

describe('dashboard step stack', () => {
  // Completed steps stay on screen: the SKU editor and product review live in
  // step 2, and currentStep() jumps to 3 as soon as validation is clean, so
  // unmounting step 2 would hide them with no way back.
  it.each([1, 2, 3, 4])('keeps every step up to %s mounted', step => {
    currentStep.mockReturnValue(step)
    const html = renderToStaticMarkup(React.createElement(DashboardPage))
    expect(html.match(/data-step=/g) ?? []).toHaveLength(step)
    for (let n = 1; n <= step; n++) expect(html).toContain(`data-step="${n}"`)
    expect(html).not.toContain(`data-step="${step + 1}"`)
  })

  // Past uploads are worth reaching before a new sheet is even picked, so the
  // history is not gated on progress the way the steps are.
  it.each([1, 2, 3, 4])('shows the upload history at step %s', step => {
    currentStep.mockReturnValue(step)
    expect(renderToStaticMarkup(React.createElement(DashboardPage))).toContain('data-history="true"')
  })
})
