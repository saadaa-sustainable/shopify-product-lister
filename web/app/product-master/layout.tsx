import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { loadMasterHub, masterHubErrorCount } from './data'

export default async function ProductMasterLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  // Nav badge = the Error Portal count. Shares the page's memoised reads; a failed read just
  // drops the badge (the page shows the error itself).
  const errors = await loadMasterHub().then(masterHubErrorCount).catch(() => 0)

  // The page renders its own PageHero (History + Know more live in its actions).
  return (
    <AppShell title="Master Hub" user={user} current="product-master" navBadges={errors ? { 'product-master': errors } : undefined} hideHeader>
      {children}
    </AppShell>
  )
}
