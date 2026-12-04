import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

// UI Canvas sits inside the normal workspace, so the left sidebar (Catalog → UI Canvas) is shown.
export default async function ContentVaultLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  return (
    <AppShell title="UI Canvas" user={user} current="content-vault" hideHeader>
      {children}
    </AppShell>
  )
}
