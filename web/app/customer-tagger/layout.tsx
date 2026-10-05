import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function CustomerTaggerLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    redirect('/login')
  }

  return (
    <AppShell
      title="Tag Customers"
      subtitle="Tag customers by their order history"
      user={user}
      current="customer-tagger"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
