import AppHeader from '@/components/AppHeader'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function DuplicateLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
      <AppHeader
        title="Product Duplicator"
        subtitle="Search · Transform · Duplicate"
        user={user}
        current="duplicate"
      />

      <AnimatedMain>
        {children}
      </AnimatedMain>
    </div>
  )
}
