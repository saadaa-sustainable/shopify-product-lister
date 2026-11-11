/** Which themes get the Dhanteras v2 page snapshots (see app/api/shopify/dhv2-snapshot). */

/** A/B test themes that also need the snapshot; each drops off the day after `until`. */
const EXTRA_THEMES: { id: string; until: string; why: string }[] = [
  { id: '168645460214', until: '2026-11-24', why: 'SMCP price A/B test theme' },
  { id: '168646377718', until: '2026-11-24', why: 'SMCP price A/B control snapshot' },
]

export function targetThemeIds(mainId: string, envIds = process.env.DHV2_THEME_IDS, today = new Date().toISOString().slice(0, 10)): string[] {
  const fromEnv = (envIds || '').split(',').map(x => x.trim()).filter(Boolean)
  if (fromEnv.length) return fromEnv
  return [mainId, ...EXTRA_THEMES.filter(t => today <= t.until).map(t => t.id)].filter((x, i, a) => a.indexOf(x) === i)
}
