import AppShell from '@/components/AppShell'
import { HistoryButton } from '@/components/history/HistoryButton'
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
      headerActions={<HistoryButton area="customer_tags" title="Customer Tagger history" />}
    >
      {children}
    </AppShell>
  )
}
