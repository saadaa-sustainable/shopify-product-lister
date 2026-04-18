import LogoutButton from '@/components/LogoutButton'
import ThemeToggle from '@/components/ThemeToggle'
import NavLinks from '@/components/NavLinks'
import { getSessionUser } from '@/lib/auth'

export default async function GraphicLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)' }}>
      <div className="sticky top-0 z-40" style={{ background: 'var(--surface)', boxShadow: 'var(--shadow-sm)' }}>
        <header className="flex items-center justify-between px-4 md:px-6 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center gap-3">
            <div className="hidden sm:block">
              <p className="font-bold text-sm leading-tight" style={{ color: 'var(--text)' }}>Shopify Product Lister</p>
              <p className="text-xs" style={{ color: 'var(--text3)' }}>Image upload · Shopify products</p>
            </div>
            <p className="font-bold text-sm sm:hidden" style={{ color: 'var(--text)' }}>Shopify Product Lister</p>
            {user && <NavLinks role={user.role} current="graphic" />}
          </div>
          <div className="flex items-center gap-2">
            {user && <span className="hidden sm:block text-xs font-medium mr-1" style={{ color: 'var(--text2)' }}>{user.name}</span>}
            <ThemeToggle />
            <LogoutButton />
          </div>
        </header>
      </div>
      <main className="flex-1 px-4 md:px-6 py-6 w-full">
        {children}
      </main>
    </div>
  )
}
