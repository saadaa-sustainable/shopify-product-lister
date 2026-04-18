import { getUsers } from '@/lib/auth'
import Card from '@/components/Card'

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
        <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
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
                const r = ROLE_LABELS[u.role] ?? ROLE_LABELS.uploader
                return (
                  <tr key={u.email} className="border-t" style={{ borderColor: 'var(--border)' }}>
                    <td className="px-4 py-3 font-semibold" style={{ color: 'var(--text)' }}>{u.name}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ color: r.color, background: r.bg }}>
                        {r.label}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Passwords reference */}
      <Card icon="🔑" title="Login Credentials" subtitle="Share these with each team member — change after first login">
        <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: 'var(--surface2)' }}>
                {['Name', 'Email', 'Password', 'Role'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map(u => {
                const r = ROLE_LABELS[u.role] ?? ROLE_LABELS.uploader
                return (
                  <tr key={u.email} className="border-t" style={{ borderColor: 'var(--border)' }}>
                    <td className="px-4 py-3 font-semibold" style={{ color: 'var(--text)' }}>{u.name}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>{u.email}</td>
                    <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text2)' }}>{u.password}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ color: r.color, background: r.bg }}>
                        {r.label}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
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
