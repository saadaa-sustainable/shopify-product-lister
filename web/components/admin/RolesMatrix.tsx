'use client'

import { Check, Minus, ShieldCheck, Upload, ImageIcon } from 'lucide-react'
import { NAV_ITEMS, NAV_GROUPS } from '@/lib/nav-items'
import type { UserRole } from '@/lib/auth'

const ROLES: { id: UserRole; label: string; blurb: string; icon: typeof ShieldCheck; cls: string }[] = [
  { id: 'admin',    label: 'Admin',    blurb: 'Everything, plus this panel.',              icon: ShieldCheck, cls: 'bg-[var(--warning-bg)] text-[var(--warning-text)]' },
  { id: 'uploader', label: 'Uploader', blurb: 'Lists, catalog tools and size charts.',       icon: Upload,      cls: 'bg-[var(--info-bg)] text-[var(--info-text)]' },
  { id: 'graphic',  label: 'Graphic',  blurb: 'Images and colours only.',                    icon: ImageIcon,   cls: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]' },
]

/** Which pages each role can open — read straight from the navigation definition, so this
 *  matrix cannot drift from what the sidebar and proxy actually enforce. */
export function RolesMatrix({ counts }: { counts: Record<UserRole, number> }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {ROLES.map(r => {
          const Icon = r.icon
          return (
            <div key={r.id} className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-4">
              <div className="flex items-center gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${r.cls}`}><Icon className="h-4 w-4" /></span>
                <div>
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">{r.label}</div>
                  <div className="text-[11.5px] text-[var(--text-tertiary)]">{counts[r.id]} member{counts[r.id] === 1 ? '' : 's'}</div>
                </div>
              </div>
              <p className="mt-2.5 text-[12.5px] text-[var(--text-secondary)]">{r.blurb}</p>
            </div>
          )
        })}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)]">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-[var(--bg-page-alt)]">
              <tr>
                <th className="px-4 py-2.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">Page</th>
                {ROLES.map(r => <th key={r.id} className="px-4 py-2.5 text-center text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">{r.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {NAV_GROUPS.map(group => {
                const items = NAV_ITEMS.filter(i => i.group === group)
                if (!items.length) return null
                return [
                  <tr key={`g-${group}`} className="border-t border-[var(--border-soft)] bg-[var(--bg-page-alt)]/60">
                    <td colSpan={ROLES.length + 1} className="px-4 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]">{group}</td>
                  </tr>,
                  ...items.map(i => {
                    const Icon = i.icon
                    return (
                      <tr key={i.id} className="border-t border-[var(--border-soft)]">
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-2 text-[var(--text-primary)]"><Icon className="h-3.5 w-3.5 text-[var(--text-tertiary)]" /> {i.label}</span>
                          <span className="ml-2 text-[11px] text-[var(--text-tertiary)]">{i.href}</span>
                        </td>
                        {ROLES.map(r => (
                          <td key={r.id} className="px-4 py-2.5 text-center">
                            {i.roles.includes(r.id)
                              ? <Check className="mx-auto h-4 w-4 text-[var(--success-text)]" aria-label="allowed" />
                              : <Minus className="mx-auto h-4 w-4 text-[var(--border-mid)]" aria-label="no access" />}
                          </td>
                        ))}
                      </tr>
                    )
                  }),
                ]
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-[var(--border-soft)] px-4 py-2.5 text-[11.5px] text-[var(--text-tertiary)]">
          Roles are fixed in code. Changing what a role can reach is a code change, not a setting — which is what keeps it honest.
        </p>
      </div>
    </div>
  )
}
