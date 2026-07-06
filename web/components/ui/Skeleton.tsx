'use client'

interface SkeletonProps {
  width?: string
  height?: string
  borderRadius?: string
  className?: string
}

/* Shimmer-sweep placeholder (spec §7.3). Shape it like the final layout. */
export default function Skeleton({
  width = '100%',
  height = '16px',
  borderRadius = '6px',
  className = '',
}: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={`skeleton ${className}`}
      style={{ width, height, borderRadius }}
    />
  )
}
