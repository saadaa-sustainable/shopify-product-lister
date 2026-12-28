/** Adding and removing a member, shared by the User Panel (api/admin/users) and Wallet → Team (api/wallet/team),
 *  so both write the sheet, the invite email and the history the same way. Callers do their own permission checks. */
import type { AuthUser, UserRole } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { sendEmail, sendInvite } from '@/lib/email'
import { ROLE_LABEL } from '@/lib/member-view'
import { escapeHtml } from '@/lib/safe-text'
import { addAuthUser, removeAuthUser, type MemberStatus } from '@/lib/user-store'

const when = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })

/** Returns whether the invite email went. */
export async function inviteMember(caller: AuthUser, m: { email: string; name: string; role: UserRole; status: MemberStatus; notes: string }, origin: string): Promise<boolean> {
  const { email, name, role, status } = m
  await addAuthUser({ email, name, role, invitedBy: caller.email, notes: m.notes, status })
  void logChange(caller.name, caller.role, 'Member invited', `${name} (${email}) as ${role}${status === 'deactivated' ? ' · deactivated' : ''}`,
    { history: { area: 'users', subjectId: email, subject: name } })

  const mailed = status === 'active'
    ? await sendInvite({ to: email, name, role: ROLE_LABEL[role], invitedBy: caller.name, loginUrl: `${origin}/login` })
    : false
  void sendEmail(`New team member: ${name}`, 'New team member', [
    { label: 'Name', value: escapeHtml(name) }, { label: 'Email', value: escapeHtml(email) }, { label: 'Role', value: ROLE_LABEL[role] },
    { label: 'Invited by', value: escapeHtml(caller.name) }, { label: 'Time', value: when() },
  ])
  return mailed
}

export async function removeMember(caller: AuthUser, member: { email: string; name: string; role: UserRole }): Promise<void> {
  const { email, name, role } = member
  await removeAuthUser(email)
  void logChange(caller.name, caller.role, 'Member removed', `${name} (${email})`,
    { history: { area: 'users', subjectId: email, subject: name } })
  void sendEmail(`Team member removed: ${name}`, 'Team member removed', [
    { label: 'Name', value: escapeHtml(name) }, { label: 'Email', value: escapeHtml(email) }, { label: 'Role', value: escapeHtml(ROLE_LABEL[role] ?? role) },
    { label: 'Removed by', value: escapeHtml(caller.name) }, { label: 'Time', value: when() },
  ])
}
