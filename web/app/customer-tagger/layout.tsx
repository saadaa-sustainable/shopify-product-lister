import AppHeader from '@/components/AppHeader'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { getActiveBrand } from '@/lib/brands/server'
import { publicBrand, listBrands } from '@/lib/brands'
import { BrandProvider } from '@/context/brand'

export default async function CustomerTaggerLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    redirect('/login')
  }

  const brand = await getActiveBrand()
  if (!brand.features.customerTagger) redirect('/dashboard')

  const allowed = listBrands()
    .filter(b => !user.brands || user.brands.includes(b.id))
    .map(b => ({ id: b.id, label: b.label }))

  return (
    <BrandProvider value={publicBrand(brand)}>
      <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
        <AppHeader
          user={user}
          current="customer-tagger"
          allowedBrands={allowed}
        />

        <AnimatedMain>
          {children}
        </AnimatedMain>
      </div>
    </BrandProvider>
  )
}
