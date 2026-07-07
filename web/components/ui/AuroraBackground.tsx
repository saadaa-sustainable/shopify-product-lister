/**
 * Reef Aurora — fixed atmospheric gradient field.
 *
 * Pure CSS: `.aurora-bg` / `.aurora-blob.b1…b5` (globals.css) own the
 * layout, colors, drift keyframes and reduced-motion kill-switch, so this
 * stays a zero-JS server component. Mount once as the first child of
 * <body>; app content sits above it in a `relative z-[1]` wrapper.
 */
export default function AuroraBackground() {
  return (
    <div className="aurora-bg" aria-hidden="true">
      <div className="aurora-blob b1" />
      <div className="aurora-blob b2" />
      <div className="aurora-blob b3" />
      <div className="aurora-blob b4" />
      <div className="aurora-blob b5" />
    </div>
  )
}
