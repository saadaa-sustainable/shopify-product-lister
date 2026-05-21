'use client';

import { useEffect } from 'react';

interface SkeletonProps {
  width?: string;
  height?: string;
  borderRadius?: string;
  className?: string;
}

export default function Skeleton({ width = '100%', height = '16px', borderRadius = '4px', className = '' }: SkeletonProps) {
  // Add animation class for shimmer effect
  useEffect(() => {
    // This could be enhanced with CSS animation
  }, []);

  return (
    <div
      className={`animate-pulse rounded ${className}`}
      style={{
        width,
        height,
        borderRadius,
        backgroundColor: 'var(--bg-muted)',
      }}
    />
  );
}