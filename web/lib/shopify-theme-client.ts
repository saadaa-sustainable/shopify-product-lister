import { guardedShopifyFetch, governedStaging, isolatedShopifyConfig } from '@/lib/shopify-change-boundary'
// Shopify Theme REST API client
// Requires write_themes + read_themes scopes

export interface ShopifyTheme {
  id: number
  name: string
  role: 'main' | 'unpublished' | 'demo'
  previewable: boolean
  processing: boolean
  created_at: string
  updated_at: string
}

export interface ThemeAsset {
  key: string
  value: string
  created_at: string
  updated_at: string
}

export class ShopifyThemeClient {
  private baseUrl: string
  private headers: Record<string, string>

  constructor(store: string, token: string, version: string) {
    this.baseUrl = `https://${store}/admin/api/${version}`
    this.headers = {
      'X-Shopify-Access-Token': token,
      'Content-Type': 'application/json',
    }
  }

  async listThemes(): Promise<ShopifyTheme[]> {
    const res = await guardedShopifyFetch(`${this.baseUrl}/themes.json`, { headers: this.headers })
    if (!res.ok) throw new Error(`Theme list failed: ${res.status} ${await res.text()}`)
    const json = await res.json()
    return json.themes as ShopifyTheme[]
  }

  async getAsset(themeId: number, assetKey: string): Promise<ThemeAsset> {
    const url = `${this.baseUrl}/themes/${themeId}/assets.json?asset[key]=${encodeURIComponent(assetKey)}`
    const res = await guardedShopifyFetch(url, { headers: this.headers })
    if (!res.ok) throw new Error(`Get asset ${assetKey} failed: ${res.status} ${await res.text()}`)
    const json = await res.json()
    return json.asset as ThemeAsset
  }

  async putAsset(themeId: number, assetKey: string, value: string): Promise<void> {
    const res = await guardedShopifyFetch(`${this.baseUrl}/themes/${themeId}/assets.json`, {
      method: 'PUT',
      headers: this.headers,
      body: JSON.stringify({ asset: { key: assetKey, value } }),
    })
    if (!res.ok) throw new Error(`Put asset ${assetKey} failed: ${res.status} ${await res.text()}`)
  }
}

export function themeClientFromEnv(): ShopifyThemeClient {
  if (governedStaging()) { const c = isolatedShopifyConfig(); return new ShopifyThemeClient(c.store, c.token, c.version) }
  const store   = process.env.SHOPIFY_STORE ?? ''
  const token   = process.env.SHOPIFY_ACCESS_TOKEN ?? ''
  const version = process.env.SHOPIFY_API_VERSION ?? '2024-10'
  if (!store || !token) throw new Error('SHOPIFY_STORE and SHOPIFY_ACCESS_TOKEN must be set')
  return new ShopifyThemeClient(store, token, version)
}
