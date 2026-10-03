import { readThemeFiles } from '../theme-file'
import type { ShopifyClient } from '../shopify-client'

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
