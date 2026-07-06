import { getSessionUser } from '@/lib/auth'
import { getActiveBrand } from '@/lib/brands/server'
import Card from '@/components/ui/Card'
import AdminCredentials from '@/components/admin/AdminCredentials'
import AdminUserManager from '@/components/admin/AdminUserManager'
import HelpTips from '@/components/ui/HelpTips'
import {
  IconUsers, IconShield, IconZap, IconRocket, IconChart,
  IconUpload, IconCopy, IconTag, IconImage,
} from '@/components/ui/icons'

const ADMIN_TIPS = [
  { icon: '1', text: 'Use the Show toggle to reveal a team member\'s password.' },
  { icon: '2', text: 'Click "Change", type the new password, then press Enter or click Save.' },
  { icon: '3', text: 'Passwords save instantly to Google Sheets — the new password works on the next login.' },
  { icon: '4', text: 'Use Quick Links below to jump to Shopify Admin or the upload log.' },
]

export default async function AdminPage() {
  const user = await getSessionUser()
  const currentEmail = user?.email ?? ''

  // Brand-aware Quick Links (active brand's store + audit sheet)
  const brand = await getActiveBrand()
  const storeDomain = process.env[brand.shopify.storeEnvKey] ?? 'admin.shopify.com'
  const sheetId = process.env[brand.sheets.sheetIdEnvKey] ?? ''
  const SHOPIFY_URL = `https://${storeDomain}/admin/products`
  const SHEET_URL = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`

  // getUsers() for credentials — uses env var USERS as fallback for password display
  const { getUsers } = await import('@/lib/auth')
  const users = getUsers()

  const quickLinks = [
    { href: SHOPIFY_URL, label: 'Shopify', icon: <IconRocket size={15} />, external: true },
    ...(sheetId ? [{ href: SHEET_URL, label: 'Sheet', icon: <IconChart size={15} />, external: true }] : []),
    { href: '/dashboard', label: 'Upload', icon: <IconUpload size={15} />, external: false },
    ...(brand.features.duplicate
      ? [{ href: '/duplicate', label: 'Duplicator', icon: <IconCopy size={15} />, external: false }]
      : []),
    ...(brand.features.customerTagger
      ? [{ href: '/customer-tagger', label: 'Tagger', icon: <IconTag size={15} />, external: false }]
      : []),
    { href: '/graphic', label: 'Images', icon: <IconImage size={15} />, external: false },
  ]

  return (
    <div className="max-w-4xl mx-auto space-y-3 sm:space-y-4">

      {/* Team members — dynamic from Google Sheets */}
      <Card icon={<IconUsers size={16} />} title="Team" subtitle="Manage roles" accent>
        <AdminUserManager currentUserEmail={currentEmail} />
      </Card>

      {/* Passwords reference */}
      <Card icon={<IconShield size={16} />} title="Credentials" subtitle="Login passwords per member">
        <HelpTips tips={ADMIN_TIPS} label="How to change password" />
        <div className="mt-3 sm:mt-4">
          <AdminCredentials users={users} />
        </div>
      </Card>

      {/* Quick links */}
      <Card icon={<IconZap size={16} />} title="Quick Links" subtitle="Jump straight to your tools">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-3">
          {quickLinks.map(link => (
            <a
              key={link.label}
              href={link.href}
              {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="spotlight glass-card-hover flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-medium border"
              style={{
                background: 'var(--bg-muted)',
                borderColor: 'var(--border-mid)',
                color: 'var(--text-secondary)',
              }}
            >
              <span className="flex-shrink-0" style={{ color: 'var(--accent-text)' }}>{link.icon}</span>
              <span className="truncate">{link.label}</span>
            </a>
          ))}
        </div>
      </Card>

    </div>
  )
}
