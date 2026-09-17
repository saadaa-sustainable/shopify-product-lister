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

  it('keeps the read-only rendering and the editable grid apart', () => {
    // The page shows the chart as a shopper sees it; editing happens only in the side panel.
    const preview = source('components/size-charts/LayoutPreview.tsx')
    expect(preview).not.toContain('<input')
    expect(preview).toContain('onEdit')
    // Every editable cell is labelled with its size and measurement for assistive tech.
    const grid = source('components/size-charts/MeasureGrid.tsx')
    expect(grid).toMatch(/aria-label=\{`\$\{sz\} \$\{h\} in inches`\}/)
    expect(grid).toMatch(/aria-label=\{`Size \$\{row \+ 1\} name`\}/)
    expect(grid).toMatch(/aria-label=\{`Measurement \$\{col \+ 1\} name`\}/)
  })

  it('provides named search and status filtering without nested row buttons', () => {
    const list = source('components/size-charts/ChartListView.tsx')
    expect(list).toMatch(/aria-label="Search[^"]*"/)
    expect(list).toMatch(/statusFilter/)
    // A row is a clickable div with a real <button> title inside it — never a div with
    // role="button" wrapping other controls, which is invalid for assistive tech.
    const row = source('components/size-charts/ChartListRow.tsx')
    expect(row).not.toContain('role="button"')
    expect(row).toMatch(/<button type="button"[^>]*onClick=\{e => \{ e\.stopPropagation\(\); onOpen\(\) \}\}/)
  })

  it('grid structure is pure and tested, not tangled in a component', () => {
    const grid = source('lib/size-chart-grid.ts')
    expect(grid).not.toMatch(/from 'react'/)
    expect(grid).toContain('export function renameSize')
    expect(source('lib/__tests__/size-chart-grid.test.ts')).toContain('rename carries values across')
  })
})
