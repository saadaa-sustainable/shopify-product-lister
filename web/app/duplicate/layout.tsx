import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function DuplicateLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Duplicate"
      subtitle="Search, transform, and duplicate products"
      user={user}
      current="duplicate"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
