import { getSessionUser } from '@/lib/auth'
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

const SHEET_URL = `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID ?? ''}/edit`
const SHOPIFY_URL = `https://${process.env.SHOPIFY_STORE ?? 'admin.shopify.com'}/admin/products`

export default async function AdminPage() {
  const user = await getSessionUser()
  const currentEmail = user?.email ?? ''

  // getUsers() for credentials — uses env var USERS as fallback for password display
  const { getUsers } = await import('@/lib/auth')
  const users = getUsers()

  return (
    <div className="max-w-4xl mx-auto space-y-4">

      {/* Team members — dynamic from Google Sheets */}
      <Card icon="👥" title="Team Members" subtitle="Add, remove, and manage roles">
        <AdminUserManager currentUserEmail={currentEmail} />
      </Card>

      {/* Passwords reference */}
      <Card icon="🔑" title="Login Credentials" subtitle="Click 👁 to reveal · click Change to update password">
        <HelpTips tips={ADMIN_TIPS} label="How to change a password" />
        <div className="mt-4">
          <AdminCredentials users={users} />
        </div>
      </Card>

      {/* Quick links */}
      <Card icon="🔗" title="Quick Links">
        <div className="flex flex-wrap gap-3">
          <a
            href={SHOPIFY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            🛍️ Shopify Admin
          </a>
          {process.env.GOOGLE_SHEET_ID && (
            <a
              href={SHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
              style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
            >
              📊 Upload Log (Google Sheet)
            </a>
          )}
          <a
            href="/dashboard"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            📦 Product Upload
          </a>
          <a
            href="/duplicate"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            📋 Product Duplicator
          </a>
          <a
            href="/customer-tagger"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            🏷️ Customer Tagger
          </a>
          <a
            href="/graphic"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
          >
            🖼️ Image Upload
          </a>
        </div>
      </Card>

    </div>
  )
}
