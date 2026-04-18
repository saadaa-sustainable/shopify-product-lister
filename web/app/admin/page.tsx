import { getUsers } from '@/lib/auth'
import Card from '@/components/Card'
import AdminCredentials from '@/components/AdminCredentials'
import HelpTips from '@/components/HelpTips'

const ADMIN_TIPS = [
  { icon: '👁', text: 'Click the eye icon to reveal a team member\'s password.' },
  { icon: '✏️', text: 'Click "Change", type the new password, then press Enter or click Save.' },
  { icon: '✅', text: 'Passwords save instantly to Google Sheets — the new password works on the next login.' },
  { icon: '🔗', text: 'Use Quick Links below to jump to Shopify Admin or the upload log.' },
]

const SHEET_URL = `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEET_ID ?? ''}/edit`
const SHOPIFY_URL = `https://${process.env.SHOPIFY_STORE ?? 'admin.shopify.com'}/admin/products`

const ROLE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  admin:    { label: 'Admin',    color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
  uploader: { label: 'Uploader', color: '#0369a1', bg: 'rgba(3,105,161,0.12)'  },
  graphic:  { label: 'Graphic',  color: '#b45309', bg: 'rgba(180,83,9,0.12)'   },
}

export default function AdminPage() {
  const users = getUsers()
  const admins   = users.filter(u => u.role === 'admin')
  const team     = users.filter(u => u.role !== 'admin')

  return (
    <div className="max-w-4xl mx-auto space-y-4">

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Admins',     value: admins.length,                        color: '#7c3aed', bg: 'rgba(124,58,237,0.08)'  },
          { label: 'Team',       value: team.length,                           color: '#0369a1', bg: 'rgba(3,105,161,0.08)'   },
          { label: 'Total',      value: users.length,                          color: 'var(--text)', bg: 'var(--surface2)'    },
        ].map(({ label, value, color, bg }) => (
          <div key={label} className="rounded-xl border p-4 text-center" style={{ background: bg, borderColor: 'var(--border)' }}>
            <div className="text-2xl font-bold" style={{ color }}>{value}</div>
            <div className="text-xs font-medium mt-0.5" style={{ color: 'var(--text3)' }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Team members */}
      <Card icon="👥" title="Team Members" subtitle="All active accounts">
        {/* Desktop table */}
        <div className="hidden sm:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: 'var(--surface2)' }}>
                {['Name', 'Email', 'Role'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map(u => {
                const rl = ROLE_LABELS[u.role] ?? ROLE_LABELS.uploader
                return (
                  <tr key={u.email} className="border-t" style={{ borderColor: 'var(--border)' }}>
                    <td className="px-4 py-3 font-semibold text-sm" style={{ color: 'var(--text)' }}>{u.name}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ color: rl.color, background: rl.bg }}>
                        {rl.label}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="sm:hidden space-y-2">
          {users.map(u => {
            const rl = ROLE_LABELS[u.role] ?? ROLE_LABELS.uploader
            return (
              <div key={u.email} className="rounded-xl border p-3 flex items-center justify-between gap-3" style={{ borderColor: 'var(--border)', background: 'var(--surface2)' }}>
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>{u.name}</p>
                  <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text3)' }}>{u.email}</p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0" style={{ color: rl.color, background: rl.bg }}>
                  {rl.label}
                </span>
              </div>
            )
          })}
        </div>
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
            style={{ background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text2)' }}
          >
            🛍️ Shopify Admin
          </a>
          {process.env.GOOGLE_SHEET_ID && (
            <a
              href={SHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
              style={{ background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text2)' }}
            >
              📊 Upload Log (Google Sheet)
            </a>
          )}
          <a
            href="/dashboard"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text2)' }}
          >
            📦 Product Upload
          </a>
          <a
            href="/graphic"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition hover:opacity-80"
            style={{ background: 'var(--surface2)', borderColor: 'var(--border2)', color: 'var(--text2)' }}
          >
            🖼️ Image Upload
          </a>
        </div>
      </Card>

    </div>
  )
}
