import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function SizeChartsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Size Charts"
      subtitle="Measurement guides and product assignments"
      user={user}
      current="size-charts"
    >
      {children}
    </AppShell>
  )
}
