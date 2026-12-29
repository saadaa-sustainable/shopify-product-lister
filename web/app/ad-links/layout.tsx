import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'

export default async function AdLinksLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader', 'graphic', 'performance'].includes(user.role)) redirect('/login')

  return (
    <AppShell title="Ad links" user={user} current="ad-links" hideHeader>
      {children}
    </AppShell>
  )
}
