import { NAV_ITEMS, navItemsForRole } from '../nav-items'

describe('navigation contract', () => {
  it('preserves route ids, hrefs, and labels', () => {
    expect(NAV_ITEMS.map(({ id, href, label }) => ({ id, href, label }))).toEqual([
      { id: 'home', href: '/home', label: 'Home' },
      { id: 'dashboard', href: '/dashboard', label: 'Upload' },
      { id: 'duplicate', href: '/duplicate', label: 'Duplicate' },
      { id: 'collections', href: '/collections', label: 'Collections' },
      { id: 'colors', href: '/colors', label: 'Colors' },
      { id: 'graphic', href: '/graphic', label: 'Images' },
      { id: 'customer-tagger', href: '/customer-tagger', label: 'Tag Customers' },
      { id: 'admin', href: '/admin', label: 'Admin' },
    ])
  })

  it('keeps role-based visibility intact', () => {
    expect(navItemsForRole('admin')).toHaveLength(8)
    expect(navItemsForRole('uploader').map(item => item.id)).toEqual([
      'home', 'dashboard', 'duplicate', 'collections', 'colors',
    ])
    expect(navItemsForRole('graphic').map(item => item.id)).toEqual(['home', 'colors', 'graphic'])
  })
})
