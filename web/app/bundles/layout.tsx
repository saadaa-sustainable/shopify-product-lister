import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function BundlesLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Bundles"
      subtitle="Pick Any N combos and what each one actually contains"
      user={user}
      current="bundles"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
