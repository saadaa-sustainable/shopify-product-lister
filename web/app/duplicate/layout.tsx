import AppHeader from '@/components/AppHeader'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { getActiveBrand } from '@/lib/brands/server'
import { publicBrand, listBrands } from '@/lib/brands'
import { BrandProvider } from '@/context/brand'

export default async function DuplicateLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) {
    redirect('/login')
  }

  const brand = await getActiveBrand()
  if (!brand.features.duplicate) redirect('/dashboard')

  const allowed = user.role === 'admin'
    ? listBrands().filter(b => !user.brands || user.brands.includes(b.id)).map(b => ({ id: b.id, label: b.label }))
    : []

  return (
    <BrandProvider value={publicBrand(brand)}>
      <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
        <AppHeader
          user={user}
          current="duplicate"
          allowedBrands={allowed}
        />

        <AnimatedMain>
          {children}
        </AnimatedMain>
      </div>
    </BrandProvider>
  )
}
