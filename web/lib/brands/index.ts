import type { BrandConfig, BrandId, PublicBrand } from './types'
import { saadaa } from './saadaa'
import { weave } from './weave'

export const BRANDS: Record<BrandId, BrandConfig> = { saadaa, weave }
export const DEFAULT_BRAND_ID: BrandId = 'saadaa'

export function getBrand(id: BrandId): BrandConfig {
  return BRANDS[id] ?? BRANDS[DEFAULT_BRAND_ID]
}

export function resolveBrandId(raw: string | undefined | null): BrandId {
  return raw && raw in BRANDS ? (raw as BrandId) : DEFAULT_BRAND_ID
}

export function listBrands(): BrandConfig[] {
  return Object.values(BRANDS)
}

export function publicBrand(brand: BrandConfig): PublicBrand {
  return {
    id: brand.id,
    label: brand.label,
    subtitle: brand.subtitle,
    storeDomain: process.env[brand.shopify.storeEnvKey] ?? '',
    logoLetter: brand.theme.logoLetter,
    features: brand.features,
    templateFile: brand.templateFile,
  }
}

export type { BrandConfig, BrandId, PublicBrand } from './types'
