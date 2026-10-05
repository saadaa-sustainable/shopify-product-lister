import type { NavRow } from './nav-entries'

/** Nesting of the storefront drawer (sections/mobile-app-nav.liquid), for the Home Nav phone preview. */
export type DrawerLink = { row: NavRow; nested: boolean }
export type DrawerSub = { kind: 'sub'; row: NavRow; items: DrawerLink[] }
export type DrawerMain = { kind: 'main'; row: NavRow; children: (DrawerSub | ({ kind: 'link' } & DrawerLink))[] }
export type DrawerTop = DrawerMain | { kind: 'sec'; row: NavRow } | ({ kind: 'link' } & DrawerLink)

/** Same state machine as the Liquid loop: open_main / open_sub decide where each block lands. */
export function buildDrawerTree(rows: NavRow[]): DrawerTop[] {
  const out: DrawerTop[] = []
  let main: DrawerMain | null = null
  let sub: DrawerSub | null = null
  for (const row of rows) {
    if (row.kind === 'category_parent') { sub = null; main = { kind: 'main', row, children: [] }; out.push(main) }
    else if (row.kind === 'category_sub') {
      sub = { kind: 'sub', row, items: [] }
      if (main) main.children.push(sub)
    } else if (row.kind === 'category_item') {
      const link: DrawerLink = { row, nested: true }
      if (sub) sub.items.push(link)
      else if (main) main.children.push({ kind: 'link', ...link })
      else out.push({ kind: 'link', ...link })
    } else if (row.kind === 'category_direct_link') {
      sub = null
      const link = { kind: 'link' as const, row, nested: false }
      if (main) main.children.push(link); else out.push(link)
    } else { sub = null; main = null; out.push({ kind: 'sec', row }) }
  }
  return out
}

