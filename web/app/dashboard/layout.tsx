import { WizardProvider } from '@/context/wizard'
import Stepper from '@/components/Stepper'
import LogoutButton from '@/components/LogoutButton'
import ThemeToggle from '@/components/ThemeToggle'
import NavLinks from '@/components/NavLinks'
import { getSessionUser } from '@/lib/auth'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()

  return (
    <WizardProvider>
      <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)' }}>

        <div className="sticky top-0 z-40" style={{ background: 'var(--surface)', boxShadow: 'var(--shadow-sm)' }}>
          <header
            className="flex items-center justify-between px-4 md:px-6 py-3 border-b"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center text-base flex-shrink-0"
                style={{ background: 'var(--accent-soft)', border: '1px solid rgba(99,102,241,0.25)' }}
              >
                🛍️
              </div>
              <div className="hidden sm:block">
                <p className="font-bold text-sm leading-tight" style={{ color: 'var(--text)' }}>Shopify Product Lister</p>
                <p className="text-xs" style={{ color: 'var(--text3)' }}>Bulk upload · AI enrichment</p>
              </div>
              <p className="font-bold text-sm sm:hidden" style={{ color: 'var(--text)' }}>Product Lister</p>
              {user && <NavLinks role={user.role} current="dashboard" />}
            </div>

            <div className="flex items-center gap-2">
              {user && (
                <div className="hidden sm:flex items-center gap-2 mr-1">
                  <span className="text-xs font-medium" style={{ color: 'var(--text2)' }}>{user.name}</span>
                  <RoleBadge role={user.role} />
                </div>
              )}
              <ThemeToggle />
              <LogoutButton />
            </div>
          </header>

          <Stepper />
        </div>

        <main className="flex-1 px-4 md:px-6 py-6 pb-20 md:pb-8 w-full space-y-4">
          {children}
        </main>

      </div>
    </WizardProvider>
  )
}

function RoleBadge({ role }: { role: string }) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    admin:    { label: 'Admin',    color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
    uploader: { label: 'Team',     color: '#0369a1', bg: 'rgba(3,105,161,0.12)'  },
    graphic:  { label: 'Graphic',  color: '#b45309', bg: 'rgba(180,83,9,0.12)'   },
  }
  const { label, color, bg } = map[role] ?? map.uploader
  return (
    <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ color, background: bg }}>
      {label}
    </span>
  )
}
