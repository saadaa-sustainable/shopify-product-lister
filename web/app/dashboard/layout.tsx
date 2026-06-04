import { WizardProvider } from '@/context/wizard'
import Stepper from '@/components/Stepper'
import AppHeader from '@/components/AppHeader'
import { AnimatedMain, AnimatedStepper } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { getActiveBrand } from '@/lib/brands/server'
import { publicBrand, listBrands } from '@/lib/brands'
import { BrandProvider } from '@/context/brand'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  const brand = await getActiveBrand()
  const allowed = user?.role === 'admin'
    ? listBrands().filter(b => !user.brands || user.brands.includes(b.id)).map(b => ({ id: b.id, label: b.label }))
    : []

  return (
    <BrandProvider value={publicBrand(brand)}>
      <WizardProvider>
        <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
          {user && (
            <AppHeader
              user={user}
              current="dashboard"
              allowedBrands={allowed}
            />
          )}

          <AnimatedStepper>
            <Stepper />
          </AnimatedStepper>

          <AnimatedMain>
            {children}
          </AnimatedMain>
        </div>
      </WizardProvider>
    </BrandProvider>
  )
}
