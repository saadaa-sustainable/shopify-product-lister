import { getSessionUser } from '@/lib/auth'
import { getActiveBrand } from '@/lib/brands/server'
import Card from '@/components/ui/Card'
import AdminCredentials from '@/components/admin/AdminCredentials'
import AdminUserManager from '@/components/admin/AdminUserManager'
import HelpTips from '@/components/ui/HelpTips'

const ADMIN_TIPS = [
  { icon: '👁', text: 'Click the eye icon to reveal a team member\'s password.' },
  { icon: '✏️', text: 'Click "Change", type the new password, then press Enter or click Save.' },
  { icon: '✅', text: 'Passwords save instantly to Google Sheets — the new password works on the next login.' },
  { icon: '🔗', text: 'Use Quick Links below to jump to Shopify Admin or the upload log.' },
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

  return (
    <div className="max-w-4xl mx-auto space-y-3 sm:space-y-4">

      {/* Team members — dynamic from Google Sheets */}
      <Card icon="👥" title="Team" subtitle="Manage roles">
        <AdminUserManager currentUserEmail={currentEmail} />
      </Card>

      {/* Passwords reference */}
      <Card icon="🔑" title="Credentials" subtitle="Click 👁 to reveal">
        <HelpTips tips={ADMIN_TIPS} label="How to change password" />
        <div className="mt-3 sm:mt-4">
          <AdminCredentials users={users} />
        </div>
      </Card>

      {/* Quick links */}
      <Card icon="🔗" title="Quick Links">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-3">
          <a
            href={SHOPIFY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            🛍️ <span className="truncate">Shopify</span>
          </a>
          {sheetId && (
            <a
              href={SHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-medium border transition hover:opacity-80"
              style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
            >
              📊 <span className="truncate">Sheet</span>
            </a>
          )}
          <a
            href="/dashboard"
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            📦 <span className="truncate">Upload</span>
          </a>
          {brand.features.duplicate && (
            <a
              href="/duplicate"
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-medium border transition hover:opacity-80"
              style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
            >
              📋 <span className="truncate">Duplicator</span>
            </a>
          )}
          {brand.features.customerTagger && (
            <a
              href="/customer-tagger"
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-medium border transition hover:opacity-80"
              style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
            >
              🏷️ <span className="truncate">Tagger</span>
            </a>
          )}
          <a
            href="/graphic"
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            🖼️ <span className="truncate">Images</span>
          </a>
        </div>
      </Card>

    </div>
  )
}
