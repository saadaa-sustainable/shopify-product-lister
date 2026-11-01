import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function ProductMediaLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  return (
    <AppShell title="Product media" user={user} current="product-media" hideHeader>
      {children}
    </AppShell>
  )
}
