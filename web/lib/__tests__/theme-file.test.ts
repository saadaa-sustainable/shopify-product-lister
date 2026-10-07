import { readThemeFiles, writeThemeFile } from '../theme-file'
import * as listerDb from '../lister-db'
import type { ShopifyClient } from '../shopify-client'

jest.mock('../lister-db', () => ({
  ...jest.requireActual('../lister-db'),
  listerDbEnabled: jest.fn(() => false),
  recordChange: jest.fn(async () => 'c1'),
  saveSnapshot: jest.fn(async () => 's1'),
}))

describe('readThemeFiles', () => {
  const realFetch = global.fetch
  afterEach(() => { global.fetch = realFetch })

  it('reads inline text bodies and downloads url bodies (large files)', async () => {
    const client = {
      graphql: jest.fn().mockResolvedValue({ theme: { files: { nodes: [
        { filename: 'templates/a.json', body: { content: '{"a":1}' } },
        { filename: 'assets/big.json', body: { url: 'https://cdn.example/big.json' } },
        { filename: 'assets/img.png', body: {} },
      ] } } }),
    } as unknown as ShopifyClient
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '{"nodes":[1,2,3]}' }) as unknown as typeof fetch

    const files = await readThemeFiles(client, 'gid://shopify/OnlineStoreTheme/1', ['templates/a.json', 'assets/big.json', 'assets/img.png'])
    expect(files.get('templates/a.json')).toBe('{"a":1}')
    expect(files.get('assets/big.json')).toBe('{"nodes":[1,2,3]}')
    expect(files.get('assets/img.png')).toBe('')
    expect(global.fetch).toHaveBeenCalledWith('https://cdn.example/big.json')
  })

  it('fails loudly when a url body cannot be downloaded', async () => {
    const client = { graphql: jest.fn().mockResolvedValue({ theme: { files: { nodes: [{ filename: 'assets/big.json', body: { url: 'https://x' } }] } } }) } as unknown as ShopifyClient
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 403 }) as unknown as typeof fetch
    await expect(readThemeFiles(client, 't', ['assets/big.json'])).rejects.toThrow(/403/)
  })
})

describe('writeThemeFile + Lister DB', () => {
  const upsertOk = { themeFilesUpsert: { userErrors: [] } }
  beforeEach(() => jest.clearAllMocks())

  it('only upserts when the DB is off', async () => {
    const client = { graphql: jest.fn().mockResolvedValue(upsertOk) } as unknown as ShopifyClient
    await writeThemeFile(client, 't', 'assets/a.json', 'new')
    expect(client.graphql).toHaveBeenCalledTimes(1)
    expect(listerDb.recordChange).not.toHaveBeenCalled()
  })

  it('reads the old version, writes, then records the change and both snapshots', async () => {
    ;(listerDb.listerDbEnabled as jest.Mock).mockReturnValue(true)
    const client = { graphql: jest.fn()
      .mockResolvedValueOnce({ theme: { files: { nodes: [{ filename: 'assets/a.json', body: { content: 'old' } }] } } })
      .mockResolvedValueOnce(upsertOk) } as unknown as ShopifyClient
    await writeThemeFile(client, 't', 'assets/a.json', 'new', { actor: 'Dev B', runId: 'r1' })
    expect(listerDb.recordChange).toHaveBeenCalledWith(expect.objectContaining({
      area: 'theme', op: 'write', actor: { label: 'Dev B' }, runId: 'r1', target: { kind: 'theme_file', id: 'assets/a.json' },
      before: { sha256: listerDb.sha256('old'), bytes: 3 }, after: { sha256: listerDb.sha256('new'), bytes: 3 },
    }))
    expect(listerDb.saveSnapshot).toHaveBeenNthCalledWith(1, expect.objectContaining({ key: 'theme:assets/a.json', content: 'old', changeId: 'c1', runId: 'r1' }))
    expect(listerDb.saveSnapshot).toHaveBeenNthCalledWith(2, expect.objectContaining({ content: 'new', changeId: 'c1', runId: 'r1' }))
  })

  it("without opts the actor is 'lister' and there is no run", async () => {
    ;(listerDb.listerDbEnabled as jest.Mock).mockReturnValue(true)
    const client = { graphql: jest.fn()
      .mockResolvedValueOnce({ theme: { files: { nodes: [] } } })
      .mockResolvedValueOnce(upsertOk) } as unknown as ShopifyClient
    await writeThemeFile(client, 't', 'assets/a.json', 'new')
    expect(listerDb.recordChange).toHaveBeenCalledWith(expect.objectContaining({ actor: { label: 'lister' }, runId: null }))
    expect(listerDb.saveSnapshot).toHaveBeenCalledTimes(1)
  })

  it('records nothing when the Shopify write fails', async () => {
    ;(listerDb.listerDbEnabled as jest.Mock).mockReturnValue(true)
    const client = { graphql: jest.fn()
      .mockResolvedValueOnce({ theme: { files: { nodes: [] } } })
      .mockResolvedValueOnce({ themeFilesUpsert: { userErrors: [{ filename: 'f', message: 'bad' }] } }) } as unknown as ShopifyClient
    await expect(writeThemeFile(client, 't', 'f', 'x')).rejects.toThrow(/bad/)
    expect(listerDb.recordChange).not.toHaveBeenCalled()
  })
})
