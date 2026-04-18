import { WizardProvider } from '@/context/wizard'
import Stepper from '@/components/Stepper'
import LogoutButton from '@/components/LogoutButton'
import ThemeToggle from '@/components/ThemeToggle'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <WizardProvider>
      <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)' }}>

        {/* Sticky header + stepper block */}
        <div className="sticky top-0 z-40" style={{ background: 'var(--surface)', boxShadow: 'var(--shadow-sm)' }}>

          {/* Top header */}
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
                <p className="font-bold text-sm leading-tight" style={{ color: 'var(--text)' }}>
                  Shopify Product Lister
                </p>
                <p className="text-xs" style={{ color: 'var(--text3)' }}>Bulk upload · AI enrichment</p>
              </div>
              <p className="font-bold text-sm sm:hidden" style={{ color: 'var(--text)' }}>Product Lister</p>
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <LogoutButton />
            </div>
          </header>

          {/* Stepper — desktop only (mobile pill is fixed bottom) */}
          <Stepper />
        </div>

        {/* Main content — full width */}
        <main className="flex-1 px-4 md:px-6 py-6 pb-20 md:pb-8 w-full space-y-4">
          {children}
        </main>

      </div>
    </WizardProvider>
  )
}
