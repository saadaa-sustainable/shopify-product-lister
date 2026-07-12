import { WizardProvider } from '@/context/wizard'
import Stepper from '@/components/Stepper'
import AppShell from '@/components/AppShell'
import { AnimatedMain, AnimatedStepper } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  return (
    <WizardProvider>
      {user ? (
        <AppShell
          title="Shopify Product Lister"
          subtitle="Validate and publish Shopify drafts"
          user={user}
          current="dashboard"
          belowHeader={<AnimatedStepper><Stepper /></AnimatedStepper>}
        >
          {children}
        </AppShell>
      ) : (
        <div className="min-h-screen flex flex-col app-canvas">
          <AnimatedStepper><Stepper /></AnimatedStepper>
          <AnimatedMain>{children}</AnimatedMain>
        </div>
      )}
    </WizardProvider>
  )
}
