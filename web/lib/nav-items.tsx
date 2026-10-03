import { Home, Upload, Copy, Sparkles, Library, Palette, ImageIcon, Users, Settings, BadgePercent, ListTree, Menu, Boxes, Ruler, Package, Layers, History, type LucideIcon } from 'lucide-react'

export type NavId =
  | 'home' | 'changelog' | 'dashboard' | 'duplicate' | 'collections'
  | 'colors' | 'graphic' | 'customer-tagger' | 'prelaunch-pricing' | 'pdp-categories' | 'home-nav'
  | 'product-master' | 'size-charts' | 'admin' | 'color-launch' | 'bundles' | 'subpages'

export const NAV_GROUPS = ['Home', 'Create', 'Catalog', 'Customers', 'Settings'] as const
export type NavGroup = (typeof NAV_GROUPS)[number]

export interface NavItem {
  href: string
  label: string
  id: NavId
  roles: string[]
  group: NavGroup
  icon: LucideIcon
}

// Single source of truth for primary navigation (sidebar + mobile drawer + home launcher).
export const NAV_ITEMS: NavItem[] = [
  { href: '/home',            label: 'Home',          id: 'home',            roles: ['admin', 'uploader', 'graphic'], group: 'Home',      icon: Home },
  { href: '/changelog',       label: 'Change log',    id: 'changelog',       roles: ['admin', 'uploader', 'graphic'], group: 'Home',      icon: History },
  { href: '/dashboard',       label: 'Upload',        id: 'dashboard',       roles: ['admin', 'uploader'],            group: 'Create',    icon: Upload },
  { href: '/duplicate',       label: 'Duplicate',     id: 'duplicate',       roles: ['admin', 'uploader'],            group: 'Create',    icon: Copy },
  { href: '/color-launch',    label: 'New Color Launch Listing', id: 'color-launch', roles: ['admin', 'uploader'],   group: 'Create',    icon: Sparkles },
  { href: '/collections',     label: 'Collections',   id: 'collections',     roles: ['admin', 'uploader'],            group: 'Catalog',   icon: Library },
  { href: '/colors',          label: 'Colors',        id: 'colors',          roles: ['admin', 'uploader', 'graphic'], group: 'Catalog',   icon: Palette },
  { href: '/graphic',         label: 'Images',        id: 'graphic',         roles: ['admin', 'graphic'],             group: 'Catalog',   icon: ImageIcon },
  { href: '/customer-tagger', label: 'Customers', id: 'customer-tagger', roles: ['admin'],                        group: 'Customers', icon: Users },
  { href: '/prelaunch-pricing', label: 'Pre-Launch', id: 'prelaunch-pricing', roles: ['admin', 'uploader'],       group: 'Catalog',   icon: BadgePercent },
  { href: '/pdp-categories',   label: 'PDP Cats', id: 'pdp-categories', roles: ['admin', 'uploader'],   group: 'Catalog',   icon: ListTree },
  { href: '/home-nav',         label: 'Home Nav', id: 'home-nav',       roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Menu },
  { href: '/product-master',   label: 'Master Hub', id: 'product-master', roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Boxes },
  { href: '/size-charts',      label: 'Size Charts', id: 'size-charts',   roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Ruler },
  { href: '/bundles',          label: 'Bundles',     id: 'bundles',       roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Package },
  { href: '/subpages',         label: 'Sub-pages',   id: 'subpages',      roles: ['admin', 'uploader'],   group: 'Catalog',   icon: Layers },
  { href: '/admin',           label: 'User Panel',    id: 'admin',           roles: ['admin'],                        group: 'Settings',  icon: Users },
]

export function navItemsForRole(role: string): NavItem[] {
  return NAV_ITEMS.filter(i => i.roles.includes(role))
}
