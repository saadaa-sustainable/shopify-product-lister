import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function HomeNavLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Home Nav"
      subtitle="The storefront drawer menu — labels, badges, images, links"
      user={user}
      current="home-nav"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
