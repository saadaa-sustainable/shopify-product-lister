import 'server-only'
import { cookies } from 'next/headers'
import { getBrand, resolveBrandId } from './index'
import type { BrandConfig, BrandId } from './types'
import { clientForBrand, ShopifyClient } from '@/lib/shopify-client'

export const BRAND_COOKIE = 'brand'

export async function getActiveBrandId(): Promise<BrandId> {
  const jar = await cookies()
  return resolveBrandId(jar.get(BRAND_COOKIE)?.value)
}

export async function getActiveBrand(): Promise<BrandConfig> {
  return getBrand(await getActiveBrandId())
}

const clientCache = new Map<BrandId, ShopifyClient>()

export async function shopifyForRequest(): Promise<ShopifyClient> {
  const id = await getActiveBrandId()
  let c = clientCache.get(id)
  if (!c) { c = clientForBrand(getBrand(id)); clientCache.set(id, c) }
  return c
}
