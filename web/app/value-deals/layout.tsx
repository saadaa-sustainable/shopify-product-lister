import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'

export default async function ValueDealsLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) redirect('/login')
  return <AppShell title="Value Deals" user={user} current="value-deals" hideHeader>{children}</AppShell>
}
