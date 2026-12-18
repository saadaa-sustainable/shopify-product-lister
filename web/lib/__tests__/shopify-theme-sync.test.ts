import {
  buildMasterSheetRows,
  buildStateSnapshot,
  diffThemeState,
  extractInlineChangelog,
  inferPageAndType,
  runShopifyThemeSync,
  sheetAlreadyCovers,
  SHOPIFY_THEME_SYNC_JOB,
  wasLoggedByLister,
  type ThemeSyncState,
} from '../shopify-theme-sync'
import * as listerDb from '../lister-db'
import * as themeFile from '../theme-file'
import * as changeLog from '../change-log'
import * as masterChangeLog from '../master-change-log'
import type { ShopifyClient } from '../shopify-client'
import type { ChangelogEntry } from '../website-changelog'

jest.mock('../lister-db', () => ({
  ...jest.requireActual('../lister-db'),
  listerDbEnabled: jest.fn(() => true),
  jobEnabled: jest.fn(async () => true),
  startRun: jest.fn(async () => 'run-1'),
  finishRun: jest.fn(async () => undefined),
  jobState: jest.fn(async () => null),
  saveJobState: jest.fn(async () => true),
  recentThemeWrites: jest.fn(async () => []),
  recordChange: jest.fn(async () => 'change-1'),
  saveSnapshot: jest.fn(async () => 'snap-1'),
}))

jest.mock('../theme-file', () => ({
  ...jest.requireActual('../theme-file'),
  readThemeFiles: jest.fn(async () => new Map()),
}))

jest.mock('../change-log', () => ({
  ...jest.requireActual('../change-log'),
  loadCredentials: jest.fn(async () => null),
}))

jest.mock('../master-change-log', () => ({
  ...jest.requireActual('../master-change-log'),
  appendMasterChange: jest.fn(async () => undefined),
}))

const MAIN_ID = 'gid://shopify/OnlineStoreTheme/161744879862'
const STAGING_ID = 'gid://shopify/OnlineStoreTheme/168645460214'

function sampleState(): ThemeSyncState {
  return {
    version: 1,
    seededAt: '2026-12-18T00:00:00Z',
    mainThemeId: MAIN_ID,
    mainThemeName: 'After PSO - Main Live Theme',
    themes: {
      [MAIN_ID]: { name: 'After PSO - Main Live Theme', role: 'MAIN', updatedAt: '2026-12-18T04:00:00Z' },
      [STAGING_ID]: { name: 'AB – SMCP 899 price test', role: 'UNPUBLISHED', updatedAt: '2026-12-18T04:00:00Z' },
    },
    files: {
      'layout/theme.liquid': { updatedAt: '2026-12-16T09:24:14Z', size: 64849, checksumMd5: 'aaa111' },
      'sections/this-is-saadaa.liquid': { updatedAt: '2026-12-16T09:24:14Z', size: 4100, checksumMd5: 'bbb222' },
      'snippets/old-unused.liquid': { updatedAt: '2026-10-01T00:00:00Z', size: 500, checksumMd5: 'ccc333' },
    },
  }
}

describe('extractInlineChangelog', () => {
  it('extracts author and clean description when comment date matches updatedAt', () => {
    const content = `{%- comment -%} CHANGE LOG BY DEVESH 18 Dec 2026: Replace baked-in 10M+ art with live counters. {%- endcomment -%}\n<div>ok</div>`
    const parsed = extractInlineChangelog(content, '2026-12-18T04:44:27Z')
    expect(parsed).toEqual({
      author: 'Devesh',
      date: '2026-12-18',
      text: 'Replace baked-in 10M+ art with live counters.',
    })
  })

  it('ignores stale inline changelogs from older dates', () => {
    const content = `/* CHANGE LOG BY DEVESH 2026-10-15: Old revision note. */`
    expect(extractInlineChangelog(content, '2026-12-18T04:44:27Z')).toBeNull()
  })
})

describe('diffThemeState', () => {
  it('detects file creates, edits, deletes and theme rename/create', () => {
    const prev = sampleState()
    const nextThemes = [
      { id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', updatedAt: '2026-12-18T05:00:00Z' },
      { id: STAGING_ID, name: 'AB – SMCP 899 (Renamed)', role: 'UNPUBLISHED', updatedAt: '2026-12-18T05:00:00Z' },
      { id: 'gid://shopify/OnlineStoreTheme/999', name: 'New Holiday Copy', role: 'UNPUBLISHED', createdAt: '2026-12-18T05:00:00Z', updatedAt: '2026-12-18T05:00:00Z' },
    ]
    const nextFiles = [
      { filename: 'layout/theme.liquid', updatedAt: '2026-12-16T09:24:14Z', size: 64849, checksumMd5: 'aaa111' },
      { filename: 'sections/this-is-saadaa.liquid', updatedAt: '2026-12-18T04:44:27Z', size: 4604, checksumMd5: 'bbb999' },
      { filename: 'snippets/saadaa-lifetime-stats.liquid', updatedAt: '2026-12-18T04:44:24Z', size: 6963, checksumMd5: 'ddd444' },
    ]

    const diff = diffThemeState(prev, nextThemes, nextThemes[0], nextFiles, '2026-12-18T05:05:00Z')
    expect(diff.mainThemeSwitched).toBe(false)
    expect(diff.themeChanges.map(t => t.kind)).toEqual(['theme_renamed', 'theme_created'])
    expect(diff.fileChanges.map(f => `${f.op}:${f.filename}`)).toEqual([
      'write:sections/this-is-saadaa.liquid',
      'create:snippets/saadaa-lifetime-stats.liquid',
      'delete:snippets/old-unused.liquid',
    ])
  })

  it('logs theme_published and avoids 800 synthetic file diffs when MAIN theme switches', () => {
    const prev = sampleState()
    const nextThemes = [
      { id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'UNPUBLISHED', updatedAt: '2026-12-18T06:00:00Z' },
      { id: STAGING_ID, name: 'AB – SMCP 899 price test', role: 'MAIN', updatedAt: '2026-12-18T06:00:00Z' },
    ]
    const diff = diffThemeState(prev, nextThemes, nextThemes[1], [], '2026-12-18T06:05:00Z')
    expect(diff.mainThemeSwitched).toBe(true)
    expect(diff.fileChanges).toEqual([])
    expect(diff.themeChanges).toHaveLength(1)
    expect(diff.themeChanges[0].kind).toBe('theme_published')
    expect(diff.themeChanges[0].themeId).toBe(STAGING_ID)
  })
})

describe('deduplication helpers', () => {
  const sampleBody = '{"products":[1,2,3]}'
  const sampleHash = listerDb.sha256(sampleBody)
  const alteredSameSizeBody = '{"products":[9,9,9]}'
  const alteredHash = listerDb.sha256(alteredSameSizeBody)

  it('skips files written by Product Lister only when theme, filename, and SHA-256 match', () => {
    const fc = {
      op: 'write' as const,
      filename: 'assets/dhv2-home-snap.json',
      themeId: MAIN_ID,
      themeName: 'After PSO - Main Live Theme',
      occurredAt: '2026-12-17T20:30:46Z',
      before: { size: 114611, checksumMd5: 'old', updatedAt: '2026-12-16T20:30:46Z' },
      after: { size: Buffer.byteLength(sampleBody, 'utf8'), checksumMd5: 'new', updatedAt: '2026-12-17T20:30:46Z' },
    }
    expect(wasLoggedByLister(fc, [{
      target_id: 'assets/dhv2-home-snap.json',
      theme_id: MAIN_ID,
      occurred_at: '2026-12-17T20:30:46.939Z',
      actor_label: 'Nightly job',
      after: { bytes: Buffer.byteLength(sampleBody, 'utf8'), sha256: sampleHash },
    }], sampleHash)).toBe(true)

    // Distinct revision within the 90s window (timestamp-only bypass attempt) must NOT be skipped
    expect(wasLoggedByLister(fc, [{
      target_id: 'assets/dhv2-home-snap.json',
      theme_id: MAIN_ID,
      occurred_at: '2026-12-17T20:30:20.000Z',
      actor_label: 'Nightly job',
      after: { bytes: Buffer.byteLength(sampleBody, 'utf8'), sha256: sampleHash },
    }], alteredHash)).toBe(false)

    // Distinct revision with identical byte size within the 10-min window (size-only bypass attempt) must NOT be skipped
    expect(Buffer.byteLength(alteredSameSizeBody, 'utf8')).toBe(Buffer.byteLength(sampleBody, 'utf8'))
    expect(wasLoggedByLister(fc, [{
      target_id: 'assets/dhv2-home-snap.json',
      theme_id: MAIN_ID,
      occurred_at: '2026-12-17T20:27:00.000Z',
      actor_label: 'Nightly job',
      after: { bytes: Buffer.byteLength(sampleBody, 'utf8'), sha256: sampleHash },
    }], alteredHash)).toBe(false)

    // Missing fetched digest or missing recorded sha256 must fail closed (never suppress audit)
    expect(wasLoggedByLister(fc, [{
      target_id: 'assets/dhv2-home-snap.json',
      theme_id: MAIN_ID,
      occurred_at: '2026-12-17T20:30:46.939Z',
      actor_label: 'Nightly job',
      after: { bytes: Buffer.byteLength(sampleBody, 'utf8'), sha256: sampleHash },
    }], null)).toBe(false)
    expect(wasLoggedByLister(fc, [{
      target_id: 'assets/dhv2-home-snap.json',
      theme_id: MAIN_ID,
      occurred_at: '2026-12-17T20:30:46.939Z',
      actor_label: 'Nightly job',
      after: { bytes: Buffer.byteLength(sampleBody, 'utf8') },
    }], sampleHash)).toBe(false)

    // Write on a different theme must NOT suppress audit on the live theme
    expect(wasLoggedByLister(fc, [{
      target_id: 'assets/dhv2-home-snap.json',
      theme_id: STAGING_ID,
      occurred_at: '2026-12-17T20:30:46.939Z',
      actor_label: 'Nightly job',
      after: { bytes: Buffer.byteLength(sampleBody, 'utf8'), sha256: sampleHash },
    }], sampleHash)).toBe(false)

    // Monitor's own rows must never suppress subsequent writes
    expect(wasLoggedByLister(fc, [{
      target_id: 'assets/dhv2-home-snap.json',
      theme_id: MAIN_ID,
      occurred_at: '2026-12-17T20:30:46.939Z',
      actor_label: 'Devesh (Shopify)',
      after: { bytes: Buffer.byteLength(sampleBody, 'utf8'), sha256: sampleHash },
    }], sampleHash)).toBe(false)
  })

  it('skips Master Sheet append only for files already covered within 45 min', () => {
    const ts = Date.parse('2026-12-18T04:44:27Z')
    const existing = [{
      row: 2447,
      day: '2026-12-18',
      time: '10:17 AM',
      ts: Date.parse('2026-12-18T04:47:00Z'),
      page: 'This is SAADAA',
      pageLabel: 'This is SAADAA',
      description: 'Updated counters',
      files: ['sections/this-is-saadaa.liquid', 'snippets/saadaa-lifetime-stats.liquid'],
    }] as ChangelogEntry[]

    expect(sheetAlreadyCovers(existing, ['sections/this-is-saadaa.liquid'], ts)).toBe(true)
    expect(sheetAlreadyCovers(existing, ['sections/this-is-saadaa.liquid', 'sections/header.liquid'], ts)).toBe(false)
    expect(sheetAlreadyCovers(existing, ['sections/header.liquid'], ts)).toBe(false)
  })

  it('builds 21-column Master Change Log 2.0 rows grouped by burst', () => {
    const { rows, skippedDuplicates } = buildMasterSheetRows([], [
      {
        op: 'write',
        filename: 'sections/header.liquid',
        themeId: MAIN_ID,
        themeName: 'After PSO - Main Live Theme',
        occurredAt: '2026-12-18T08:00:00Z',
        before: { size: 1000, checksumMd5: 'a', updatedAt: '2026-12-17T08:00:00Z' },
        after: { size: 1050, checksumMd5: 'b', updatedAt: '2026-12-18T08:00:00Z' },
        actorLabel: 'Devesh (Shopify)',
        summary: 'Updated sections/header.liquid — Fix sticky height',
        note: 'Fix sticky height',
        sha256: 'abc',
      },
      {
        op: 'create',
        filename: 'snippets/header-promo.liquid',
        themeId: MAIN_ID,
        themeName: 'After PSO - Main Live Theme',
        occurredAt: '2026-12-18T08:01:00Z',
        before: null,
        after: { size: 420, checksumMd5: 'c', updatedAt: '2026-12-18T08:01:00Z' },
        actorLabel: 'Devesh (Shopify)',
        summary: 'Created snippets/header-promo.liquid',
        note: '',
        sha256: 'def',
      },
    ], 'After PSO - Main Live Theme')

    expect(skippedDuplicates).toBe(0)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveLength(21)
    expect(rows[0][0]).toBe('2026-12-18')
    expect(rows[0][6]).toBe('sections/header.liquid, snippets/header-promo.liquid')
    expect(rows[0][7]).toBe('Devesh')
    expect(rows[0][19]).toBe('Shopify auto-sync')
    expect(inferPageAndType(['sections/header.liquid'])).toEqual({
      page: 'Sitewide (layout / header / nav)',
      type: 'ui_home',
    })
  })
})

describe('runShopifyThemeSync', () => {
  beforeEach(() => jest.clearAllMocks())

  it('seeds baseline on first run without emitting false create events', async () => {
    const client = {
      graphql: jest.fn()
        .mockResolvedValueOnce({ themes: { nodes: [{ id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-12-18T04:46:41Z' }] } })
        .mockResolvedValueOnce({ theme: { files: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ filename: 'layout/theme.liquid', size: '64849', createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-12-16T09:24:14Z', checksumMd5: 'aaa111' }] } } }),
    } as unknown as ShopifyClient

    const res = await runShopifyThemeSync(client)
    expect(res.seeded).toBe(true)
    expect(res.fileChangesRecorded).toBe(0)
    expect(listerDb.recordChange).not.toHaveBeenCalled()
    expect(listerDb.saveJobState).toHaveBeenCalledWith(SHOPIFY_THEME_SYNC_JOB, expect.objectContaining({ version: 1, mainThemeId: MAIN_ID }))
  })

  it('records direct Shopify edits with inline changelog, snapshot, and advances state', async () => {
    const baseline = buildStateSnapshot(
      [{ id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', updatedAt: '2026-12-18T04:00:00Z' }],
      { id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', updatedAt: '2026-12-18T04:00:00Z' },
      [{ filename: 'sections/rich-text.liquid', size: 18000, updatedAt: '2026-12-16T09:00:00Z', checksumMd5: 'oldmd5' }],
      '2026-12-18T00:00:00Z',
      '2026-12-18T04:00:00Z',
    )
    ;(listerDb.jobState as jest.Mock).mockResolvedValueOnce(baseline)
    ;(themeFile.readThemeFiles as jest.Mock).mockResolvedValueOnce(new Map([
      ['sections/rich-text.liquid', '{%- comment -%} CHANGE LOG BY DEVESH 18 Dec 2026: Live customer counter banner. {%- endcomment -%}'],
    ]))
    ;(changeLog.loadCredentials as jest.Mock).mockResolvedValueOnce(null)

    const client = {
      graphql: jest.fn()
        .mockResolvedValueOnce({ themes: { nodes: [{ id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-12-18T04:44:29Z' }] } })
        .mockResolvedValueOnce({ theme: { files: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ filename: 'sections/rich-text.liquid', size: '18618', createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-12-18T04:44:29Z', checksumMd5: 'newmd5' }] } } }),
    } as unknown as ShopifyClient

    const res = await runShopifyThemeSync(client, { source: 'vercel-cron' })
    expect(res.ok).toBe(true)
    expect(res.fileChangesDetected).toBe(1)
    expect(res.fileChangesRecorded).toBe(1)
    expect(res.snapshotsSaved).toBe(1)
    expect(listerDb.recordChange).toHaveBeenCalledWith(expect.objectContaining({
      area: 'theme',
      op: 'write',
      target: { kind: 'theme_file', id: 'sections/rich-text.liquid', label: 'After PSO - Main Live Theme' },
      actor: { label: 'Devesh (Shopify)' },
      summary: 'Updated sections/rich-text.liquid — Live customer counter banner.',
      sourceKey: 'shopify-theme-sync:161744879862:sections/rich-text.liquid:2026-12-18T04:44:29Z:newmd5',
    }))
    expect(listerDb.saveSnapshot).toHaveBeenCalledTimes(1)
    expect(masterChangeLog.appendMasterChange).not.toHaveBeenCalled()
    expect(listerDb.finishRun).toHaveBeenCalledWith('run-1', expect.objectContaining({ status: 'ok' }))
  })

  it('skips exact Lister write by SHA-256 but records a tampering edit made 30s later with identical byte size', async () => {
    const listerBody = '{"v":1,"items":["a"]}'
    const tamperedBody = '{"v":1,"items":["x"]}'
    expect(Buffer.byteLength(listerBody, 'utf8')).toBe(Buffer.byteLength(tamperedBody, 'utf8'))

    const baseline = buildStateSnapshot(
      [{ id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', updatedAt: '2026-12-18T04:00:00Z' }],
      { id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', updatedAt: '2026-12-18T04:00:00Z' },
      [
        { filename: 'assets/dhv2-home-snap.json', size: 10, updatedAt: '2026-12-17T00:00:00Z', checksumMd5: 'old1' },
        { filename: 'assets/saw-tabs.json', size: 10, updatedAt: '2026-12-17T00:00:00Z', checksumMd5: 'old2' },
      ],
      '2026-12-18T00:00:00Z',
      '2026-12-18T04:00:00Z',
    )
    ;(listerDb.jobState as jest.Mock).mockResolvedValueOnce(baseline)
    ;(listerDb.recentThemeWrites as jest.Mock).mockResolvedValueOnce([
      {
        target_id: 'assets/dhv2-home-snap.json',
        theme_id: MAIN_ID,
        occurred_at: '2026-12-18T05:00:00Z',
        actor_label: 'Nightly job',
        after: { bytes: Buffer.byteLength(listerBody, 'utf8'), sha256: listerDb.sha256(listerBody) },
      },
      {
        target_id: 'assets/saw-tabs.json',
        theme_id: MAIN_ID,
        occurred_at: '2026-12-18T05:00:00Z',
        actor_label: 'Nightly job',
        after: { bytes: Buffer.byteLength(listerBody, 'utf8'), sha256: listerDb.sha256(listerBody) },
      },
    ])
    ;(themeFile.readThemeFiles as jest.Mock).mockResolvedValueOnce(new Map([
      ['assets/dhv2-home-snap.json', listerBody],
      ['assets/saw-tabs.json', tamperedBody],
    ]))
    ;(changeLog.loadCredentials as jest.Mock).mockResolvedValueOnce(null)

    const client = {
      graphql: jest.fn()
        .mockResolvedValueOnce({ themes: { nodes: [{ id: MAIN_ID, name: 'After PSO - Main Live Theme', role: 'MAIN', createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-12-18T05:00:30Z' }] } })
        .mockResolvedValueOnce({
          theme: {
            files: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                { filename: 'assets/dhv2-home-snap.json', size: String(Buffer.byteLength(listerBody, 'utf8')), createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-12-18T05:00:01Z', checksumMd5: 'md5-lister' },
                { filename: 'assets/saw-tabs.json', size: String(Buffer.byteLength(tamperedBody, 'utf8')), createdAt: '2026-09-10T00:00:00Z', updatedAt: '2026-12-18T05:00:30Z', checksumMd5: 'md5-tampered' },
              ],
            },
          },
        }),
    } as unknown as ShopifyClient

    const res = await runShopifyThemeSync(client, { source: 'vercel-cron' })
    expect(res.ok).toBe(true)
    expect(res.fileChangesDetected).toBe(2)
    expect(res.skippedListerWrites).toBe(1)
    expect(res.fileChangesRecorded).toBe(1)
    expect(res.snapshotsSaved).toBe(1)
    expect(listerDb.recordChange).toHaveBeenCalledTimes(1)
    expect(listerDb.recordChange).toHaveBeenCalledWith(expect.objectContaining({
      target: { kind: 'theme_file', id: 'assets/saw-tabs.json', label: 'After PSO - Main Live Theme' },
      after: expect.objectContaining({ sha256: listerDb.sha256(tamperedBody) }),
    }))
    expect(listerDb.saveSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      key: 'theme:assets/saw-tabs.json',
      content: tamperedBody,
    }))
  })
})
