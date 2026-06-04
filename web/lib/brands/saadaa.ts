import type { BrandConfig } from './types'

export const saadaa: BrandConfig = {
  id: 'saadaa',
  label: 'Saadaa',
  subtitle: 'Bulk product uploader',
  currency: 'INR',
  shopify: { storeEnvKey: 'SAADAA_SHOPIFY_STORE', tokenEnvKey: 'SAADAA_SHOPIFY_ACCESS_TOKEN' },
  theme: { light: {}, dark: {}, logoLetter: 'S' },
  variants: 'single',
  sku: 'auto',
  metafieldNamespace: 'custom',
  features: {
    upload: true, duplicate: true, customerTagger: true, graphic: true, admin: true,
    aiTags: true, sheetsLog: true, emailNotifications: true,
  },
  sheets: { sheetIdEnvKey: 'SAADAA_GOOGLE_SHEET_ID' },
  templateFile: '/products_template_saadaa.xlsx',
}
