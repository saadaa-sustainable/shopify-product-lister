import AppHeader from '@/components/AppHeader'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function CustomerTaggerLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    redirect('/login')
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
      <AppHeader
        title="Tag Customers"
        subtitle="Tag customers by their order history"
        user={user}
        current="customer-tagger"
      />

      <AnimatedMain>
        {children}
      </AnimatedMain>
    </div>
  )
}
