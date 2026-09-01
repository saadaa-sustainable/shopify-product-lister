import AppShell from '@/components/AppShell'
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
      subtitle="The nomenclature masters — Shopify-synced product warehouse plus every taxonomy dimension and its codes"
      user={user}
      current="product-master"
      headerActions={<KnowMoreButton />}
    >
      {children}
    </AppShell>
  )
}
