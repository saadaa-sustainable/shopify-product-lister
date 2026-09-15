import { anomalies, mapCells, cleanCell,
  gridFromStrings, cellOf, insertRow, deleteRow, insertCol, deleteCol,
  renameSize, renameHeader, swapRows, swapCols, clearValues, toTsv, pasteBlock, importTable,
} from '@/lib/size-chart-grid'

const base = () => gridFromStrings('S, M, L', 'WAIST, HIP', {
  S: { WAIST: '29" - 31"', HIP: '35" - 36"' },
  M: { WAIST: '32" - 34"', HIP: '37" - 38"' },
  L: { WAIST: '35" - 37"', HIP: '39" - 40"' },
})

describe('size-chart grid', () => {
  test('rename carries values across, never orphans them', () => {
    const g = renameHeader(base(), 0, 'chest')
    expect(g.headers).toEqual(['CHEST', 'HIP'])
    expect(cellOf(g, 'S', 'CHEST')).toBe('29" - 31"')
    expect(cellOf(g, 'S', 'WAIST')).toBe('')
    const r = renameSize(g, 1, 'medium')
    expect(r.sizes).toEqual(['S', 'MEDIUM', 'L'])
    expect(cellOf(r, 'MEDIUM', 'CHEST')).toBe('32" - 34"')
    expect(r.cells.M).toBeUndefined()
  })

  test('rename onto an existing name is refused', () => {
    expect(renameSize(base(), 0, 'M')).toEqual(base())
    expect(renameHeader(base(), 0, 'hip').headers).toEqual(['WAIST', 'HIP'])
  })

  test('insert and delete keep the grid rectangular and names unique', () => {
    let g = insertRow(base(), 1)
    expect(g.sizes).toEqual(['S', 'NEW SIZE', 'M', 'L'])
    expect(g.cells['NEW SIZE']).toEqual({ WAIST: '', HIP: '' })
    g = insertRow(g, 0)
    expect(g.sizes[0]).toBe('NEW SIZE 2')
    g = insertCol(g, 2)
    expect(g.headers).toEqual(['WAIST', 'HIP', 'MEASURE'])
    expect(cellOf(g, 'S', 'MEASURE')).toBe('')
    g = deleteCol(g, 0)
    expect(g.headers).toEqual(['HIP', 'MEASURE'])
    expect(g.cells.S.WAIST).toBeUndefined()
    g = deleteRow(g, 0)
    expect(g.sizes).toEqual(['S', 'NEW SIZE', 'M', 'L'])
  })

  test('swap and clear', () => {
    expect(swapRows(base(), 0, 1).sizes).toEqual(['M', 'S', 'L'])
    expect(swapRows(base(), 0, -1)).toEqual(base())
    expect(swapCols(base(), 0, 1).headers).toEqual(['HIP', 'WAIST'])
    expect(cellOf(clearValues(base(), 'row', 0), 'S', 'WAIST')).toBe('')
    expect(cellOf(clearValues(base(), 'row', 0), 'M', 'WAIST')).toBe('32" - 34"')
    expect(cellOf(clearValues(base(), 'col', 1), 'M', 'HIP')).toBe('')
    expect(cellOf(clearValues(base(), 'all'), 'L', 'HIP')).toBe('')
  })

  test('paste a block anchored at a cell, growing the grid when it overflows', () => {
    const r = pasteBlock(base(), '1\t2\t3\n4\t5\t6\n7\t8\t9\n10\t11\t12', 1, 1)!
    expect(r.rows).toBe(4); expect(r.cols).toBe(3)
    expect(r.grid.headers).toEqual(['WAIST', 'HIP', 'MEASURE 3', 'MEASURE 4'])
    // anchored at row 1 with four rows: rows 1-4, so two new sizes
    expect(r.grid.sizes).toEqual(['S', 'M', 'L', 'SIZE 4', 'SIZE 5'])
    expect(cellOf(r.grid, 'M', 'HIP')).toBe('1"')
    expect(cellOf(r.grid, 'SIZE 5', 'MEASURE 4')).toBe('12"')
    expect(cellOf(r.grid, 'S', 'WAIST')).toBe('29" - 31"')   // untouched
  })

  test('paste that carries the size column skips it', () => {
    const r = pasteBlock(base(), 'S\t1\t2\nM\t3\t4', 0, 0)!
    expect(r.cols).toBe(2)
    expect(cellOf(r.grid, 'S', 'WAIST')).toBe('1"')
    expect(cellOf(r.grid, 'M', 'HIP')).toBe('4"')
    expect(r.grid.headers).toEqual(['WAIST', 'HIP'])
  })

  test('single value paste is left to the browser', () => {
    expect(pasteBlock(base(), '42', 0, 0)).toBeNull()
  })

  test('import a whole table, either separator, dash corner ignored', () => {
    const tsv = importTable('-\tBUST\tLENGTH\nXS\t30\t20\nS\t32\t21')
    expect(tsv.ok && tsv.grid.sizes).toEqual(['XS', 'S'])
    expect(tsv.ok && tsv.grid.headers).toEqual(['BUST', 'LENGTH'])
    const csv = importTable('SIZE,BUST,HIP\nM,"34",35" - 36"\n-,x,y')
    expect(csv.ok && csv.grid.sizes).toEqual(['M'])
    expect(csv.ok && cellOf(csv.grid, 'M', 'BUST')).toBe('34"')
    expect(csv.ok && cellOf(csv.grid, 'M', 'HIP')).toBe('35" - 36"')   // inch marks survive
    expect(importTable('just one line').ok).toBe(false)
  })

  test('tsv round-trips through import', () => {
    const r = importTable(toTsv(base()))
    expect(r.ok && r.grid).toEqual(base())
  })
})

describe('cleanCell', () => {
  it('unwraps the clipboard quoting Excel and Sheets put around a cell holding an inch mark', () => {
    expect(cleanCell('"27"""')).toBe('27"')
    expect(cleanCell('"35"" - 36"""')).toBe('35" - 36"')
  })
  it('gives bare numbers and ranges the inch mark', () => {
    expect(cleanCell('27')).toBe('27"')
    expect(cleanCell('33.5')).toBe('33.5"')
    expect(cleanCell('35 - 36')).toBe('35" - 36"')
    expect(cleanCell('35–36')).toBe('35" - 36"')
  })
  it('leaves already-marked or non-numeric values alone', () => {
    expect(cleanCell('27"')).toBe('27"')
    expect(cleanCell('Free size')).toBe('Free size')
    expect(cleanCell('')).toBe('')
  })
})

describe('anomalies + mapCells', () => {
  const g = gridFromStrings('S, M, L', 'WAIST, HIP', {
    S: { WAIST: '29" - 31"', HIP: '35"' },
    M: { WAIST: '32" - 34"', HIP: '34"' },   // hip shrinks — the typo we want caught
    L: { WAIST: '35" - 37"', HIP: '39"' },
  })
  it('flags a measurement that gets smaller as the size goes up', () => {
    const out = anomalies(g, ['S', 'M', 'L'])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ size: 'M', header: 'HIP', value: '34"' })
  })
  it('leaves a clean run alone and ignores non-numeric cells', () => {
    const clean = gridFromStrings('S, M', 'WAIST', { S: { WAIST: '29"' }, M: { WAIST: 'Free size' } })
    expect(anomalies(clean, ['S', 'M'])).toEqual([])
  })
  it('maps every cell, leaving the shape untouched', () => {
    const out = mapCells(g, v => v.replace(/"/g, ''))
    expect(cellOf(out, 'S', 'WAIST')).toBe('29 - 31')
    expect(out.sizes).toEqual(g.sizes)
  })
})
