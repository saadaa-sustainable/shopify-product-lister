import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function GraphicLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'graphic'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Image Upload"
      subtitle="Shopify product images"
      user={user}
      current="graphic"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
