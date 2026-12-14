import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import './wallet.css'

export default async function WalletLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') redirect('/login')

  return (
    <AppShell title="Wallet" user={user} current="wallet" hideHeader>
      {children}
    </AppShell>
  )
}
