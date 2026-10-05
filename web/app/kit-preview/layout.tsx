import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

/** Admin-only review page for the redesign kit. Not in the nav. */
export default async function KitPreviewLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') redirect('/login')

  return (
    <AppShell title="Kit preview" user={user} navBadges={{ 'product-master': 42 }} hideHeader>
      {children}
    </AppShell>
  )
}
