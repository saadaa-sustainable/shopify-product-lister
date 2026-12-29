'use client'

import { NAV_ITEMS, NAV_GROUPS } from '@/lib/nav-items'
import type { UserRole } from '@/lib/auth'
import { Glyph } from '@/components/kit'
import { RolePill } from './member-ui'

const ROLES: { id: UserRole; blurb: string }[] = [
  { id: 'admin', blurb: 'Everything, plus this panel.' },
  { id: 'uploader', blurb: 'Lists, catalog tools and size charts.' },
  { id: 'graphic', blurb: 'Images and colours only.' },
  { id: 'wallet', blurb: 'Wallet only, up to ₹500 a credit.' },
  { id: 'wallet_lead', blurb: 'Wallet only, up to ₹2,000, sheets and the store credit team.' },
  { id: 'performance', blurb: 'Ad links only: makes and copies links for ads.' },
]

/** Every page in nav order, so the chips read the same way the sidebar does. */
const PAGES = NAV_GROUPS.flatMap(g => NAV_ITEMS.filter(i => i.group === g))

/** One role's access map: a chip per page, green when the role can open it, struck through when not. */
export function AccessMap({ role }: { role: UserRole }) {
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-3">
      {PAGES.map(i => {
        const ok = i.roles.includes(role)
        return (
          <li key={i.id} title={`${i.label} · ${i.href}`}
            className={`flex min-h-[30px] min-w-0 items-center gap-1.5 rounded-[9px] border px-2 text-[12px] font-semibold ${ok
              ? 'border-[color-mix(in_srgb,var(--k-green)_30%,transparent)] bg-[color-mix(in_srgb,var(--k-green)_12%,var(--k-paper))] text-[var(--k-green)]'
              : 'border-dashed border-[var(--k-line)] bg-[var(--k-track)] text-[var(--k-mute-2)] line-through'}`}>
            <Glyph kind={i.glyph} size={16} className={ok ? undefined : 'opacity-50'} />
            <span className="truncate">{i.label}</span>
            <span className="sr-only">{ok ? 'allowed' : 'no access'}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** Which pages each role can open — read straight from the navigation definition, so this
 *  cannot drift from what the sidebar and proxy actually enforce. */
export function RolesMatrix({ counts }: { counts: Record<UserRole, number> }) {
  return (
    <section className="flex flex-col gap-3" aria-label="Roles and permissions">
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
        {ROLES.map(r => (
          <div key={r.id} className="k-panel flex flex-col gap-2.5">
            <span className="flex items-center gap-2">
              <RolePill role={r.id} />
              <span className="text-[12px] text-[var(--k-mute)]">{counts[r.id]} member{counts[r.id] === 1 ? '' : 's'}</span>
              <span className="ml-auto text-[12px] font-semibold text-[var(--k-ink-3)]">{PAGES.filter(i => i.roles.includes(r.id)).length}/{PAGES.length} pages</span>
            </span>
            <span className="text-[13px] text-[var(--k-ink-3)]">{r.blurb}</span>
            <AccessMap role={r.id} />
          </div>
        ))}
      </div>
      <p className="k-ps m-0">Roles are fixed in code. Changing what a role can reach is a code change, not a setting — which is what keeps it honest.</p>
    </section>
  )
}
