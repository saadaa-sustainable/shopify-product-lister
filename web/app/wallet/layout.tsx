import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { canUseWallet } from '@/lib/wallet-rules'
import { WalletMe } from './me'
import './wallet.css'

export default async function WalletLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !canUseWallet(user.role)) redirect('/login')

  return (
    <AppShell title="Wallet" user={user} current="wallet" hideHeader>
      <WalletMe value={{ role: user.role, email: user.email }}>{children}</WalletMe>
    </AppShell>
  )
}
