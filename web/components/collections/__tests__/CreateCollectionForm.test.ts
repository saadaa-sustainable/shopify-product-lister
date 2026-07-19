import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

jest.mock('@/components/ui/Toast', () => ({
  useToast: () => ({ show: jest.fn() }),
}))

import CreateCollectionForm from '../CreateCollectionForm'

describe('new collection layout', () => {
  it('renders the Shopify-style summary before collection items', () => {
    const html = renderToStaticMarkup(React.createElement(CreateCollectionForm, {
      onBack: jest.fn(),
      onCreated: jest.fn(),
    }))
    const summaryIndex = html.indexOf('data-collection-summary')
    const productsIndex = html.indexOf('data-collection-products')

    expect(summaryIndex).toBeGreaterThan(-1)
    expect(productsIndex).toBeGreaterThan(summaryIndex)
    expect(html.slice(summaryIndex, productsIndex)).toContain('id="col-title"')
    expect(html.slice(summaryIndex, productsIndex)).toContain('id="col-desc"')
    expect(html.slice(summaryIndex, productsIndex)).toContain('accept="image/*"')
    expect(html.slice(productsIndex)).toContain('aria-label="Search products by title"')
    expect(html).not.toContain('Collection type')
  })
})
