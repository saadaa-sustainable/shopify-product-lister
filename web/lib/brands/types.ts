export type BrandId = 'saadaa' | 'weave'

export interface BrandFeatures {
  upload: boolean
  duplicate: boolean
  customerTagger: boolean
  graphic: boolean
  admin: boolean
  aiTags: boolean
  sheetsLog: boolean
  emailNotifications: boolean
}

/** CSS custom-property name → value, applied under [data-brand="<id>"]. */
export type ThemeTokens = Record<string, string>

export interface BrandTheme {
  light: ThemeTokens
  dark: ThemeTokens
  /** Single letter shown in the header logo badge. */
  logoLetter: string
}

export interface BrandConfig {
  id: BrandId
  label: string
  subtitle: string
  currency: string
  shopify: { storeEnvKey: string; tokenEnvKey: string; apiVersion?: string }
  theme: BrandTheme
  variants: 'single' | 'size+fabric'
  sku: 'auto' | 'manual'
  descriptionFooter?: string
  metafieldNamespace: string
  features: BrandFeatures
  sheets: { sheetIdEnvKey: string }
  /** Public path (under /public) of this brand's downloadable Excel template. */
  templateFile: string
}

/** Public subset safe to send to the browser. */
export interface PublicBrand {
  id: BrandId
  label: string
  subtitle: string
  storeDomain: string
  logoLetter: string
  features: BrandFeatures
  templateFile: string
}
