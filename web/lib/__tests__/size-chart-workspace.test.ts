import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Toggle } from '../../components/ui/Toggle'

const source = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8')

describe('SaaS workspace interaction contracts', () => {
  it('renders a named, natively disabled button switch without form submission', () => {
    const html = renderToStaticMarkup(createElement(Toggle, {
      checked: true, disabled: true, label: 'Show archived charts', onChange: () => {},
    }))
    expect(html).toMatch(/<button[^>]*role="switch"/)
    expect(html).toContain('type="button"')
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain('disabled=""')
    expect(html).toMatch(/aria-label="Show archived charts"|aria-labelledby="[^"]+"/)
  })

  it('separates converted preview from editable inch values', () => {
    const page = source('app/size-charts/page.tsx')
    const preview = source('components/size-charts/ChartPreview.tsx')
    expect(page).toContain('<ChartPreview')
    expect(preview).toContain('inchesToCm')
    expect(page).not.toMatch(/unit === 'IN'\s*\?\s*<input/)
    expect(page).toMatch(/aria-label=\{[^\n]*(?:s|size)[^\n]*(?:h|header)[^\n]*\}/)
  })

  it('provides named search and status filtering without nested row buttons', () => {
    const page = source('app/size-charts/page.tsx')
    expect(page).toMatch(/aria-label="Search[^\"]*"/)
    expect(page).toMatch(/statusFilter|filterStatus/)
    expect(page).not.toContain('role="button"')
  })
})
