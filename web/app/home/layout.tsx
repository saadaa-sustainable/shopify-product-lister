import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function HomeLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  return (
    <AppShell
      title="Saadaa Lister"
      subtitle="Choose a tool to get started"
      user={user}
      current="home"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
