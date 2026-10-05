import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function PdpCategoriesLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  // The page renders its own PageHero (History lives in its actions).
  return (
    <AppShell title="PDP Categories" user={user} current="pdp-categories" hideHeader>
      {children}
    </AppShell>
  )
}
