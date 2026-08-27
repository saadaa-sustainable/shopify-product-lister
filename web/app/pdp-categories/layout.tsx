import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function PdpCategoriesLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    <AppShell
      title="PDP Categories"
      subtitle="Which collection drives a product's FAQ and breadcrumb"
      user={user}
      current="pdp-categories"
    >
      {children}
    </AppShell>
  )
}
