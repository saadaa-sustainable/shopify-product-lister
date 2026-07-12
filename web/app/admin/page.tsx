import { getSessionUser } from '@/lib/auth'
import Card from '@/components/ui/Card'
import AdminCredentials from '@/components/admin/AdminCredentials'
import AdminUserManager from '@/components/admin/AdminUserManager'
import HelpTips from '@/components/ui/HelpTips'
import { Users, KeyRound, Link as LinkIcon, ShoppingBag, Package, ClipboardList, Tag, ImageIcon, BarChart3, Eye, Pencil, CheckCircle2 } from 'lucide-react'

const ADMIN_TIPS = [
  { icon: <Eye className="w-4 h-4" />, text: 'Click the eye icon to reveal a team member\'s password.' },
  { icon: <Pencil className="w-4 h-4" />, text: 'Click the pencil icon, type the new password, then press Enter or the check to save.' },
  { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Passwords save instantly to Google Sheets. The new password works on the next login.' },
  { icon: <LinkIcon className="w-4 h-4" />, text: 'Use Quick Links below to jump to Shopify Admin or the upload log.' },
]

const SHEET_URL = `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID ?? ''}/edit`
const SHOPIFY_URL = `https://${process.env.SHOPIFY_STORE ?? 'admin.shopify.com'}/admin/products`

const quickLinks = [
  { href: SHOPIFY_URL, label: 'Shopify', icon: <ShoppingBag className="h-4 w-4" />, external: true },
  { href: '/dashboard', label: 'Upload', icon: <Package className="h-4 w-4" />, external: false },
  { href: '/duplicate', label: 'Duplicator', icon: <ClipboardList className="h-4 w-4" />, external: false },
  { href: '/customer-tagger', label: 'Tagger', icon: <Tag className="h-4 w-4" />, external: false },
  { href: '/graphic', label: 'Images', icon: <ImageIcon className="h-4 w-4" />, external: false },
]

export default async function AdminPage() {
  const user = await getSessionUser()
  const currentEmail = user?.email ?? ''

  // getUsers() for credentials — uses env var USERS as fallback for password display
  const { getUsers } = await import('@/lib/auth')
  const users = getUsers()

  const sheetLink = process.env.GOOGLE_SHEET_ID
    ? { href: SHEET_URL, label: 'Sheet', icon: <BarChart3 className="h-4 w-4" />, external: true }
    : null

  const allLinks = sheetLink
    ? [quickLinks[0], sheetLink, ...quickLinks.slice(1)]
    : quickLinks

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3 lg:items-start">

      {/* Team members — bento hero tile (2/3 width on desktop) */}
      <div className="lg:col-span-2">
        <Card icon={<Users className="w-5 h-5" />} title="Team" subtitle="Roles and access">
          <AdminUserManager currentUserEmail={currentEmail} />
        </Card>
      </div>

      {/* Right rail — quick links + credentials stacked (1/3 width on desktop) */}
      <div className="space-y-4 sm:space-y-5 lg:col-span-1">
        {/* Quick links — compact chip tile */}
        <nav aria-label="Quick links" className="glass-card px-3 py-3 sm:px-5 sm:py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
              <LinkIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Quick links
            </span>
            {allLinks.map(link => (
              <a
                key={link.href}
                href={link.href}
                target={link.external ? '_blank' : undefined}
                rel={link.external ? 'noopener noreferrer' : undefined}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-muted)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)] hover:text-[var(--text-primary)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
              >
                <span aria-hidden="true">{link.icon}</span>
                <span className="truncate">{link.label}</span>
              </a>
            ))}
          </div>
        </nav>

        {/* Passwords reference */}
        <Card icon={<KeyRound className="w-5 h-5" />} title="Credentials" subtitle="Reveal or change passwords">
          <HelpTips tips={ADMIN_TIPS} label="How to change password" />
          <div className="mt-3 sm:mt-4">
            <AdminCredentials users={users} />
          </div>
        </Card>
      </div>

    </div>
  )
}
