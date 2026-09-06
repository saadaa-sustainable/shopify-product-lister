import { parseCountdowns, applyCountdown, toLocal } from '../countdowns'

const RAW = `/*
 * banner
 */
${JSON.stringify({
  sections: {
    launch: { type: 'behtar-cotton-launch', settings: { ea_start: '2026-08-29 12:00', ea_end: '2026-09-05 12:00', ea_hours: 24 } },
    old: { type: 'gap-twill-launch', disabled: true, settings: { ea_start: '2026-08-01 12:00', ea_end: '2026-08-08 12:00', ea_hours: 48 } },
    main: {
      type: 'main-product',
      blocks: {
        ea: { type: 'liquid', name: 'EDD', settings: { liquid: "<script>var START = new Date('2026-08-29T12:00:00+05:30').getTime();\nvar END   = new Date('2026-09-05T12:00:00+05:30').getTime();\nvar CYCLE = 48 * 3600000;</script>" } },
        legacy: { type: 'liquid', name: 'Old', disabled: true, settings: { liquid: 'const targetDate = new Date("2026-05-19T12:00:00+05:30")' } },
        plain: { type: 'liquid', settings: { liquid: '<p>no dates</p>' } },
      },
    },
  },
}, null, 2)}`

test('toLocal normalises every stored shape', () => {
  expect(toLocal('2026-09-05 12:00')).toBe('2026-09-05T12:00')
  expect(toLocal('2026-09-05T12:00:00+05:30')).toBe('2026-09-05T12:00')
  expect(toLocal('2026-09-05')).toBe('2026-09-05T12:00')
  expect(toLocal('')).toBeNull()
  expect(toLocal('soon')).toBeNull()
})

test('parses live section settings and script blocks, skips disabled ones', () => {
  expect(parseCountdowns('t.json', RAW)).toEqual([
    { file: 't.json', key: 'launch', label: 'behtar-cotton-launch', kind: 'settings', start: '2026-08-29T12:00', end: '2026-09-05T12:00', hours: 24 },
    { file: 't.json', key: 'main/ea', label: 'EDD', kind: 'script', start: '2026-08-29T12:00', end: '2026-09-05T12:00', hours: 48 },
  ])
})

test('applies a settings patch and keeps the banner + other sections', () => {
  const out = applyCountdown(RAW, { key: 'launch', start: null, end: '2026-09-07T12:00', hours: null })
  expect(out.startsWith('/*\n * banner\n */')).toBe(true)
  const [row] = parseCountdowns('t.json', out)
  expect(row).toMatchObject({ start: '2026-08-29T12:00', end: '2026-09-07T12:00', hours: 24 })
  expect(JSON.parse(out.slice(out.indexOf('*/') + 2)).sections.old.settings.ea_end).toBe('2026-08-08 12:00')
})

test('applies a script patch inside the liquid string', () => {
  const out = applyCountdown(RAW, { key: 'main/ea', start: '2026-09-01T10:00', end: '2026-09-07T12:00', hours: 24 })
  expect(out).toContain("var START = new Date('2026-09-01T10:00:00+05:30').getTime()")
  expect(out).toContain("var END   = new Date('2026-09-07T12:00:00+05:30').getTime()")
  expect(out).toContain('var CYCLE = 24 * 3600000')
  expect(parseCountdowns('t.json', out)[1]).toMatchObject({ start: '2026-09-01T10:00', end: '2026-09-07T12:00', hours: 24 })
})

test('rejects unknown keys and bad times', () => {
  expect(() => applyCountdown(RAW, { key: 'nope', start: null, end: null, hours: null })).toThrow('not in template')
  expect(() => applyCountdown(RAW, { key: 'launch', start: null, end: '7 Sept', hours: null })).toThrow('Bad time')
})
