import AppShell from '@/components/AppShell'
import { HistoryButton } from '@/components/history/HistoryButton'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function PrelaunchPricingLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Pre-Launch Pricing"
      subtitle="Display-only launch prices by style tag"
      user={user}
      current="prelaunch-pricing"
      headerActions={<HistoryButton area="prelaunch" title="Pre-Launch history" />}
    >
      {children}
    </AppShell>
  )
}
