import type { PageHeroProps } from '@/components/kit'

/** Master Hub hero copy — shared by the page (server, error state) and MasterHubTabs (client). */
export const MASTER_HUB_HERO = {
  glyph: 'cube',
  kicker: 'Catalog · Nomenclature masters',
  title: 'Master Hub',
  text: 'The Shopify-synced product warehouse and its taxonomy: every product code with its master category, sub category, fabric and fit code — and what still isn’t mapped.',
} satisfies Pick<PageHeroProps, 'glyph' | 'kicker' | 'title' | 'text'>
