import AppHeader from '@/components/AppHeader'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function GraphicLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'graphic'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
      <AppHeader
        title="Image Upload"
        subtitle="Shopify product images"
        user={user}
        current="graphic"
      />

      <AnimatedMain>
        {children}
      </AnimatedMain>
    </div>
  )
}
