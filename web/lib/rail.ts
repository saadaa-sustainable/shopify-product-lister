/**
 * Side-nav rail (copied from DAM's `dam:rail-pinned`, owner 2026-10-06): desktop nav is a
 * 72px icon rail that opens over the page on hover/focus; "Keep open" pins it at full
 * width. The choice lives in this browser only. `<html data-rail="pinned">` is the source
 * of truth for layout so the head script can set it before first paint (no width jump).
 */
export const RAIL_KEY = 'lister:rail-pinned'

/** Runs in <head> before paint — same job as the dark-mode script next to it. */
export const RAIL_BOOT_SCRIPT = `try{if(localStorage.getItem('${RAIL_KEY}')==='1')document.documentElement.dataset.rail='pinned'}catch(e){}`

export function readRailPinned(store: Pick<Storage, 'getItem'> | undefined): boolean {
  try { return store?.getItem(RAIL_KEY) === '1' } catch { return false }
}

/** Remember the choice and flip the layout attribute in one place. */
export function saveRailPinned(pinned: boolean, store: Pick<Storage, 'setItem'> | undefined, root: { dataset: DOMStringMap }): void {
  if (pinned) root.dataset.rail = 'pinned'
  else delete root.dataset.rail
  try { store?.setItem(RAIL_KEY, pinned ? '1' : '0') } catch { /* storage blocked — layout still flips */ }
}
