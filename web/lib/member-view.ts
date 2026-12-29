import type { UserRole } from '@/lib/auth'
import { navItemsForRole, NAV_ITEMS } from '@/lib/nav-items'
import type { SheetUser, MemberStatus } from '@/lib/user-store'

const DAY = 86_400_000

/** A member as the panel and the profile page render them. Nothing secret leaves here — there
 *  is no password to leak, and the sign-in history is reduced to a 30-day count. */
export interface Member {
  email: string; name: string; role: UserRole; status: MemberStatus; position: number
  addedAt: string; invitedBy: string; lastLogin: string; picture: string; notes: string
  /** Sign-ins in the last 30 days. */
  logins30: number
  /** Pages this member's role can open, out of every page in the app. */
  pages: number
  pagesTotal: number
}

export function memberView(u: SheetUser): Member {
  const cutoff = Date.now() - 30 * DAY
  return {
    email: u.email, name: u.name, role: u.role, status: u.status, position: u.position,
    addedAt: u.addedAt, invitedBy: u.invitedBy, lastLogin: u.lastLogin, picture: u.picture, notes: u.notes,
    logins30: u.logins.filter(t => new Date(t).getTime() >= cutoff).length,
    pages: navItemsForRole(u.role).length,
    pagesTotal: NAV_ITEMS.length,
  }
}

export const ROLE_LABEL: Record<UserRole, string> = { admin: 'Admin', uploader: 'Uploader', graphic: 'Graphic', wallet: 'Store credit', wallet_lead: 'Store credit lead', performance: 'Performance' }
export const ROLE_BLURB: Record<UserRole, string> = {
  admin: 'everything, plus the User Panel',
  uploader: 'listing, catalog tools and size charts',
  graphic: 'images and colours only',
  wallet: 'Wallet only, up to ₹500 a credit',
  wallet_lead: 'Wallet only, up to ₹2,000 a credit, sheets and the store credit team',
  performance: 'Ad links only: makes and copies links for ads',
}
