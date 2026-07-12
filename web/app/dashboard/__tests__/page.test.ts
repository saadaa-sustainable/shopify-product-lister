import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const useWizard = jest.fn(() => ({ state: {}, dispatch: jest.fn() }))
const currentStep = jest.fn(() => 1)

jest.mock('@/context/wizard', () => ({ useWizard, currentStep }))
jest.mock('@/components/steps/StepUpload', () => () => React.createElement('section', { 'data-step': '1' }))
jest.mock('next/dynamic', () => (loader: () => Promise<unknown>) => {
  const source = loader.toString()
  const step = source.includes('StepValidate') ? '2' : source.includes('StepUploadShopify') ? '3' : '4'
  return () => React.createElement('section', { 'data-step': step })
})

import DashboardPage from '../page'

describe('dashboard active step', () => {
  it.each([1, 2, 3, 4])('renders only step %s', step => {
    currentStep.mockReturnValue(step)
    const html = renderToStaticMarkup(React.createElement(DashboardPage))
    expect((html.match(/data-step=/g) ?? [])).toHaveLength(1)
    expect(html).toContain(`data-step="${step}"`)
  })
})
