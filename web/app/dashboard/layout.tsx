import { WizardProvider } from '@/context/wizard'
import Stepper from '@/components/Stepper'
import AppHeader from '@/components/AppHeader'
import { AnimatedMain, AnimatedStepper } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()

  return (
    <WizardProvider>
      <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
        {user && (
          <AppHeader
            title="Shopify Product Lister"
            subtitle="Bulk upload · AI enrichment"
            user={user}
            current="dashboard"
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
  )
}
