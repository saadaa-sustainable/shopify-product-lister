import { Home, Upload, Copy, Sparkles, Library, Palette, ImageIcon, FolderOpen, Users, Settings, BadgePercent, ListTree, Menu, Boxes, Ruler, Package, Layers, History, AlarmClock, Gift, Wallet, Link2, ShoppingBag, type LucideIcon } from 'lucide-react'
import type { GlyphKind } from '@/components/kit/Glyph'

export type NavId =
  | 'home' | 'changelog' | 'dashboard' | 'duplicate' | 'collections'
  | 'colors' | 'graphic' | 'customer-tagger' | 'prelaunch-pricing' | 'pdp-categories' | 'home-nav'
  | 'product-master' | 'size-charts' | 'admin' | 'color-launch' | 'bundles' | 'subpages' | 'nightly' | 'giftcards' | 'wallet' | 'product-media' | 'content-vault' | 'swatch-order' | 'stock-price-drop' | 'ad-links' | 'value-deals'

export const NAV_GROUPS = ['Home', 'Create', 'Catalog', 'Operations', 'Customers', 'Settings'] as const
export type NavGroup = (typeof NAV_GROUPS)[number]

export interface NavItem {
  href: string
  label: string
  id: NavId
  roles: string[]
  group: NavGroup
  icon: LucideIcon
  /** Duotone kit glyph used by the redesigned sidebar. */
  glyph: GlyphKind
}

// Single source of truth for primary navigation (sidebar + mobile drawer + home launcher).
export const NAV_ITEMS: NavItem[] = [
  { href: '/home',            label: 'Home',          id: 'home',            roles: ['admin', 'uploader', 'graphic'], group: 'Home',      icon: Home, glyph: 'home' },
  { href: '/changelog',       label: 'Change log',    id: 'changelog',       roles: ['admin', 'uploader', 'graphic'], group: 'Home',      icon: History, glyph: 'log' },
  { href: '/dashboard',       label: 'Upload',        id: 'dashboard',       roles: ['admin', 'uploader'],            group: 'Create',    icon: Upload, glyph: 'sheet' },
  { href: '/duplicate',       label: 'Duplicate',     id: 'duplicate',       roles: ['admin', 'uploader'],            group: 'Create',    icon: Copy, glyph: 'copy' },
  { href: '/color-launch',    label: 'New Color Launch', id: 'color-launch', roles: ['admin', 'uploader'],   group: 'Create',    icon: Sparkles, glyph: 'spark' },
  { href: '/ad-links',        label: 'Ad links',      id: 'ad-links',        roles: ['admin', 'uploader', 'graphic', 'performance'], group: 'Create',    icon: Link2, glyph: 'clipboard' },
  { href: '/collections',     label: 'Collections',   id: 'collections',     roles: ['admin', 'uploader'],            group: 'Catalog',   icon: Library, glyph: 'folder' },
  { href: '/colors',          label: 'Colors',        id: 'colors',          roles: ['admin', 'uploader', 'graphic'], group: 'Catalog',   icon: Palette, glyph: 'swatch' },
  { href: '/graphic',         label: 'Images',        id: 'graphic',         roles: ['admin', 'graphic'],             group: 'Catalog',   icon: ImageIcon, glyph: 'image' },
  { href: '/product-media',   label: 'Product media', id: 'product-media',  roles: ['admin', 'uploader', 'graphic'], group: 'Catalog', icon: FolderOpen, glyph: 'folder' },
  { href: '/content-vault',   label: 'UI Canvas', id: 'content-vault', roles: ['admin', 'uploader', 'graphic'],            group: 'Catalog', icon: ImageIcon, glyph: 'image' },
  { href: '/customer-tagger', label: 'Customers', id: 'customer-tagger', roles: ['admin'],                        group: 'Customers', icon: Users, glyph: 'people' },
  { href: '/giftcards',       label: 'Gift cards',    id: 'giftcards',       roles: ['admin'],                        group: 'Customers', icon: Gift, glyph: 'box' },
  { href: '/wallet',          label: 'Wallet',        id: 'wallet',          roles: ['admin', 'wallet', 'wallet_lead'],                        group: 'Customers', icon: Wallet, glyph: 'key' },
  { href: '/prelaunch-pricing', label: 'Pre-Launch', id: 'prelaunch-pricing', roles: ['admin', 'uploader'],       group: 'Catalog',   icon: BadgePercent, glyph: 'tag' },
  { href: '/pdp-categories',   label: 'PDP Cats', id: 'pdp-categories', roles: ['admin', 'uploader'],   group: 'Catalog',   icon: ListTree, glyph: 'toggle' },
  { href: '/home-nav',         label: 'Home Nav', id: 'home-nav',       roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Menu, glyph: 'menu' },
  { href: '/product-master',   label: 'Master Hub', id: 'product-master', roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Boxes, glyph: 'cube' },
  { href: '/size-charts',      label: 'Size Charts', id: 'size-charts',   roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Ruler, glyph: 'ruler' },
  { href: '/bundles',          label: 'Bundles',     id: 'bundles',       roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Package, glyph: 'box' },
  { href: '/value-deals',      label: 'Value Deals', id: 'value-deals',   roles: ['admin', 'uploader'],   group: 'Catalog',   icon: ShoppingBag, glyph: 'tag' },
  { href: '/subpages',         label: 'Sub-pages',   id: 'subpages',      roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Layers, glyph: 'layers' },
  { href: '/nightly',          label: 'Nightly jobs', id: 'nightly',      roles: ['admin', 'uploader'],   group: 'Operations', icon: AlarmClock, glyph: 'alarm' },
  { href: '/swatch-order',    label: 'Swatch order', id: 'swatch-order', roles: ['admin', 'uploader'],    group: 'Operations', icon: Palette, glyph: 'swatch' },
  { href: '/stock-price-drop', label: 'Stock price drop', id: 'stock-price-drop', roles: ['admin', 'uploader'], group: 'Operations', icon: BadgePercent, glyph: 'tag' },
  { href: '/admin',           label: 'User Panel',    id: 'admin',           roles: ['admin'],                        group: 'Settings',  icon: Users, glyph: 'key' },
]

export function navItemsForRole(role: string): NavItem[] {
  return NAV_ITEMS.filter(i => i.roles.includes(role))
}
