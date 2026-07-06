# Revert Mechanism — Design v2 → Design v1

The entire redesign lives on branch `redesign/v2-obsidian`. The original design
is permanently anchored at the git tag **`design-v1-original`** (commit `218e554`)
and on `main`, which the redesign never touches.

## 1. Full revert (before merge) — zero risk

Nothing to do. `main` still is design v1. Just:

```bash
git checkout main
```

Deploys from `main` (Vercel) are unaffected until you deliberately merge.

## 2. Full revert (after merging v2 into main)

```bash
git checkout main
git revert -m 1 <merge-commit-sha>   # clean history, keeps v2 recoverable
# — or, destructive but exact —
git reset --hard design-v1-original  # then: git push --force-with-lease
```

Prefer `git revert` on shared branches; `reset --hard` only if you accept
rewriting history.

## 3. Partial revert — restore individual v1 files

Any file, any time:

```bash
git checkout design-v1-original -- web/app/globals.css
git checkout design-v1-original -- web/components/AppHeader.tsx
# etc.
```

Note: v2 adds new files (`web/components/ui/ConfirmDialog.tsx`,
`ProgressOverlay.tsx`, `AnimatedNumber.tsx`, `icons.tsx`, `FXLayer.tsx`).
Reverting `globals.css` alone while keeping v2 components will degrade visuals
but nothing crashes — v2 keeps every v1 CSS variable name alive.

## 4. Inspect v1 without switching branches

```bash
git show design-v1-original:web/app/globals.css | less
git diff design-v1-original..redesign/v2-obsidian -- web/
```

## 5. Safety guarantees built into v2

- **No functional/API changes**: all `app/api/**` routes, `lib/**` business
  logic, auth, brand gating, wizard state are byte-identical unless a commit
  message explicitly says otherwise.
- **Token compatibility**: every v1 CSS variable (`--bg-base`, `--accent`,
  `--on-accent`, …) still exists in v2 with new values — mixed v1/v2 components
  render coherently during partial reverts.
- **No dependency changes**: v2 uses only packages already in
  `web/package.json` (framer-motion, canvas-confetti) + `next/font` (built-in).
- **Docs**: v1 inventory in `2026-07-07-baseline-design-v1.md`; v2 contract in
  `2026-07-07-design-v2-obsidian-spec.md`.
