import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function ColorLaunchLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <AppShell
      title="New Color Launch"
      subtitle="Launch new colorways across a product family, and see every run"
      user={user}
      current="color-launch"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
