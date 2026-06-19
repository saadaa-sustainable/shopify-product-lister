import { getSessionUser } from '@/lib/auth'
import Card from '@/components/ui/Card'
import AdminCredentials from '@/components/admin/AdminCredentials'
import AdminUserManager from '@/components/admin/AdminUserManager'
import HelpTips from '@/components/ui/HelpTips'
import { Users, KeyRound, Link as LinkIcon, ShoppingBag, Package, ClipboardList, Tag, ImageIcon, BarChart3, Eye, Pencil, CheckCircle2 } from 'lucide-react'

const ADMIN_TIPS = [
  { icon: <Eye className="w-4 h-4" />, text: 'Click the eye icon to reveal a team member\'s password.' },
  { icon: <Pencil className="w-4 h-4" />, text: 'Click "Change", type the new password, then press Enter or click Save.' },
  { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Passwords save instantly to Google Sheets — the new password works on the next login.' },
  { icon: <LinkIcon className="w-4 h-4" />, text: 'Use Quick Links below to jump to Shopify Admin or the upload log.' },
]

const SHEET_URL = `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID ?? ''}/edit`
const SHOPIFY_URL = `https://${process.env.SHOPIFY_STORE ?? 'admin.shopify.com'}/admin/products`

const quickLinks = [
  { href: SHOPIFY_URL, label: 'Shopify', icon: <ShoppingBag className="w-4 h-4" />, external: true },
  { href: '/dashboard', label: 'Upload', icon: <Package className="w-4 h-4" />, external: false },
  { href: '/duplicate', label: 'Duplicator', icon: <ClipboardList className="w-4 h-4" />, external: false },
  { href: '/customer-tagger', label: 'Tagger', icon: <Tag className="w-4 h-4" />, external: false },
  { href: '/graphic', label: 'Images', icon: <ImageIcon className="w-4 h-4" />, external: false },
]

export default async function AdminPage() {
  const user = await getSessionUser()
  const currentEmail = user?.email ?? ''

  // getUsers() for credentials — uses env var USERS as fallback for password display
  const { getUsers } = await import('@/lib/auth')
  const users = getUsers()

  const sheetLink = process.env.GOOGLE_SHEET_ID
    ? { href: SHEET_URL, label: 'Sheet', icon: <BarChart3 className="w-4 h-4" />, external: true }
    : null

  const allLinks = sheetLink
    ? [quickLinks[0], sheetLink, ...quickLinks.slice(1)]
    : quickLinks

  return (
    <div className="max-w-5xl mx-auto">

      {/* Bento dashboard — varied-size tiles on lg+, single-column stack on mobile.
          Each grid cell wraps an existing <Card> (itself a .solid-card) and adds
          the shared hover-lift; inner card markup + all handlers are untouched. */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 [grid-auto-flow:dense] items-start">

        {/* Quick links — thin wide tile across the top row */}
        <div className="lg:col-span-3 transition-transform duration-200 hover:-translate-y-1 active:scale-[0.99]">
          <Card icon={<LinkIcon className="w-5 h-5" />} title="Quick Links">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-3">
              {allLinks.map(link => (
                <a
                  key={link.href}
                  href={link.href}
                  target={link.external ? '_blank' : undefined}
                  rel={link.external ? 'noopener noreferrer' : undefined}
                  className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl text-xs sm:text-sm font-medium border transition-transform hover:opacity-80 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={{ background: 'var(--bg-muted)', borderColor: 'var(--border-mid)', color: 'var(--text-secondary)' }}
                >
                  <span aria-hidden="true">{link.icon}</span>
                  <span className="truncate">{link.label}</span>
                </a>
              ))}
            </div>
          </Card>
        </div>

        {/* Team members — wide hero tile (2 of 3 cols) */}
        <div className="lg:col-span-2 transition-transform duration-200 hover:-translate-y-1 active:scale-[0.99]">
          <Card icon={<Users className="w-5 h-5" />} title="Team" subtitle="Manage roles">
            <AdminUserManager currentUserEmail={currentEmail} />
          </Card>
        </div>

        {/* Passwords reference — side tile (1 of 3 cols) */}
        <div className="lg:col-span-1 transition-transform duration-200 hover:-translate-y-1 active:scale-[0.99]">
          <Card icon={<KeyRound className="w-5 h-5" />} title="Credentials" subtitle="Click eye to reveal">
            <HelpTips tips={ADMIN_TIPS} label="How to change password" />
            <div className="mt-3 sm:mt-4">
              <AdminCredentials users={users} />
            </div>
          </Card>
        </div>

      </div>
    </div>
  )
}
