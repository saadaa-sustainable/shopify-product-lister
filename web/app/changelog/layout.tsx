import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function ChangelogLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  return (
    <AppShell
      title="Change log"
      subtitle="Every change the website team shipped"
      user={user}
      current="changelog"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
