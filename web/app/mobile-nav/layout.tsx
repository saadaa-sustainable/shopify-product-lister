import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function MobileNavLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) redirect('/login')

  return (
    <AppShell
      title="App Nav"
      subtitle="Order and label the mobile menu"
      user={user}
      current="mobile-nav"
    >
      {children}
    </AppShell>
  )
}
