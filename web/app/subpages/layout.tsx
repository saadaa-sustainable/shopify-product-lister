import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function SubpagesLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Shop All sub-pages"
      subtitle="Nightly product snapshots behind the gender sub-pages"
      user={user}
      current="subpages"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
