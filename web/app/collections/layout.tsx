import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function CollectionsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Collections"
      subtitle="Create, find, and update metafields"
      user={user}
      current="collections"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
