import { cn } from '@/lib/utils';

interface SkeletonProps {
  width?: string;
  height?: string;
  borderRadius?: string;
  className?: string;
}

/** Shimmer skeleton — sweeps a reef-tinted highlight across the bar. */
export default function Skeleton({ width = '100%', height = '16px', borderRadius = '8px', className }: SkeletonProps) {
  return (
    <div
      className={cn('shimmer', className)}
      style={{
        width,
        height,
        borderRadius,
      }}
      aria-hidden="true"
    />
  );
}
