import { WizardProvider } from '@/context/wizard'
import AppShell from '@/components/AppShell'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  // The page renders its own <PageHero> and the step journey (components/Stepper).
  return (
    <WizardProvider>
      {user ? (
        <AppShell
          title="Shopify Product Lister"
          subtitle="Validate and publish Shopify drafts"
          user={user}
          current="dashboard"
          hideHeader
        >
          {children}
        </AppShell>
      ) : (
        <div className="min-h-screen flex flex-col app-canvas">
          <AnimatedMain>{children}</AnimatedMain>
        </div>
      )}
    </WizardProvider>
  )
}
