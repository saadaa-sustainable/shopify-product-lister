import type { BrandConfig } from './types'

export const weave: BrandConfig = {
  id: 'weave',
  label: "We'ave By Shubhkari",
  subtitle: 'Bulk product uploader',
  currency: 'INR',
  shopify: { storeEnvKey: 'WEAVE_SHOPIFY_STORE', tokenEnvKey: 'WEAVE_SHOPIFY_ACCESS_TOKEN' },
  theme: { light: {}, dark: {}, logoLetter: 'W' },
  variants: 'size+fabric',
  sku: 'manual',
  descriptionFooter:
    '<p>Question about the fit?</p>' +
    '<p>WhatsApp us or call us at +91-9660120003</p>' +
    '<p>Email : weavebyshubhkari@gmail.com</p>',
  metafieldNamespace: 'custom',
  features: {
    upload: true, duplicate: false, customerTagger: false, graphic: true, admin: true,
    aiTags: true, sheetsLog: true, emailNotifications: false,
  },
  sheets: { sheetIdEnvKey: 'WEAVE_GOOGLE_SHEET_ID' },
  templateFile: '/products_template_weave.xlsx',
}
