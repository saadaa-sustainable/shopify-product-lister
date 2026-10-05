import { buildDrawerTree } from '../nav-drawer-tree'
import type { NavKind, NavRow } from '../nav-entries'

const row = (id: string, kind: NavKind): NavRow => ({ id, kind, title: id, depth: 0, index: 0, span: 1, url: '', badge: '', imageRef: '', content: '', disabled: false, badgeBg: '', badgeFg: '', openByDefault: false })

test('nests blocks the way the Liquid loop does', () => {
  const t = buildDrawerTree([
    row('women', 'category_parent'), row('bottoms', 'category_sub'), row('pants', 'category_item'),
    row('whites', 'category_direct_link'), row('stray', 'category_item'),
    row('linen', 'secondary_link'), row('after', 'category_item'),
  ])
  expect(t.map(n => n.kind)).toEqual(['main', 'sec', 'link'])
  const main = t[0] as Extract<typeof t[number], { kind: 'main' }>
  expect(main.children.map(c => c.row.id)).toEqual(['bottoms', 'whites', 'stray'])
  const sub = main.children[0] as Extract<typeof main.children[number], { kind: 'sub' }>
  expect(sub.items.map(i => i.row.id)).toEqual(['pants'])
})
