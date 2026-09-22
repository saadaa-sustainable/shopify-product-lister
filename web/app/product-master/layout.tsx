import AppShell from '@/components/AppShell'
import { HistoryButton } from '@/components/history/HistoryButton'
import { KnowMoreButton } from '@/components/product-master/KnowMore'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function ProductMasterLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Master Hub"
      subtitle="The nomenclature masters — Shopify-synced product warehouse plus the product taxonomy and its codes"
      user={user}
      current="product-master"
      headerActions={<div className="flex items-center gap-2"><HistoryButton area="product_master" title="Master Hub history" /><KnowMoreButton /></div>}
    >
      {children}
    </AppShell>
  )
}
