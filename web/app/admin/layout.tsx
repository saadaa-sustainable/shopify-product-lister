import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    redirect('/login')
  }

  return (
    <AppShell
      title="User Panel"
      subtitle="Who can sign in, and what each role can reach"
      user={user}
      current="admin"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
