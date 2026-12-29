import { NAV_ITEMS, navItemsForRole } from '../nav-items'

// Contract refreshed 2026-08-31 — it had drifted three pages behind the real nav
// (prelaunch-pricing, pdp-categories, and the customer-tagger rename) and failed on a clean tree.
describe('navigation contract', () => {
  it('preserves route ids, hrefs, and labels', () => {
    expect(NAV_ITEMS.map(({ id, href, label }) => ({ id, href, label }))).toEqual([
      { id: 'home', href: '/home', label: 'Home' },
      { id: 'changelog', href: '/changelog', label: 'Change log' },
      { id: 'dashboard', href: '/dashboard', label: 'Upload' },
      { id: 'duplicate', href: '/duplicate', label: 'Duplicate' },
      { id: 'color-launch', href: '/color-launch', label: 'New Color Launch' },
      { id: 'ad-links', href: '/ad-links', label: 'Ad links' },
      { id: 'collections', href: '/collections', label: 'Collections' },
      { id: 'colors', href: '/colors', label: 'Colors' },
      { id: 'graphic', href: '/graphic', label: 'Images' },
      { id: 'product-media', href: '/product-media', label: 'Product media' },
      { id: 'content-vault', href: '/content-vault', label: 'UI Canvas' },
      { id: 'customer-tagger', href: '/customer-tagger', label: 'Customers' },
      { id: 'giftcards', href: '/giftcards', label: 'Gift cards' },
      { id: 'wallet', href: '/wallet', label: 'Wallet' },
      { id: 'prelaunch-pricing', href: '/prelaunch-pricing', label: 'Pre-Launch' },
      { id: 'pdp-categories', href: '/pdp-categories', label: 'PDP Cats' },
      { id: 'home-nav', href: '/home-nav', label: 'Home Nav' },
      { id: 'product-master', href: '/product-master', label: 'Master Hub' },
      { id: 'size-charts', href: '/size-charts', label: 'Size Charts' },
      { id: 'bundles', href: '/bundles', label: 'Bundles' },
      { id: 'value-deals', href: '/value-deals', label: 'Value Deals' },
      { id: 'subpages', href: '/subpages', label: 'Sub-pages' },
      { id: 'nightly', href: '/nightly', label: 'Nightly jobs' },
      { id: 'swatch-order', href: '/swatch-order', label: 'Swatch order' },
      { id: 'stock-price-drop', href: '/stock-price-drop', label: 'Stock price drop' },
      { id: 'admin', href: '/admin', label: 'User Panel' },
    ])
  })

  it('keeps role-based visibility intact', () => {
    expect(navItemsForRole('admin')).toHaveLength(NAV_ITEMS.length)
    expect(navItemsForRole('uploader').map(item => item.id)).toEqual([
      'home', 'changelog', 'dashboard', 'duplicate', 'color-launch', 'ad-links', 'collections', 'colors', 'product-media', 'content-vault',
      'prelaunch-pricing', 'pdp-categories', 'home-nav', 'product-master', 'size-charts', 'bundles', 'value-deals', 'subpages', 'nightly', 'swatch-order', 'stock-price-drop',
    ])
    expect(navItemsForRole('graphic').map(item => item.id)).toEqual(['home', 'changelog', 'ad-links', 'colors', 'graphic', 'product-media', 'content-vault'])
  })
})
