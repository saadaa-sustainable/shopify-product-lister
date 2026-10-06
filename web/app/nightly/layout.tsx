import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function NightlyLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) redirect('/login')

  return (
    <AppShell title="Nightly jobs" user={user} current="nightly" hideHeader>
      {children}
    </AppShell>
  )
}
