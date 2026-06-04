import 'server-only'
import { cookies } from 'next/headers'
import { getBrand, resolveBrandId } from './index'
import type { BrandConfig, BrandId } from './types'

export const BRAND_COOKIE = 'brand'

export async function getActiveBrandId(): Promise<BrandId> {
  const jar = await cookies()
  return resolveBrandId(jar.get(BRAND_COOKIE)?.value)
}

export async function getActiveBrand(): Promise<BrandConfig> {
  return getBrand(await getActiveBrandId())
}
