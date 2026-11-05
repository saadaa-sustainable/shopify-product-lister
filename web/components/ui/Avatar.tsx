'use client';

import * as AvatarPrimitive from '@radix-ui/react-avatar';
import { cn } from '@/lib/utils';

interface AvatarProps {
  src?: string;
  alt?: string;
  fallback: string;
  className?: string;
  size?: number;
}

/** Minimal avatar with flat fallback. */
export function Avatar({ src, alt, fallback, className, size = 32 }: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      className={cn('relative inline-flex shrink-0 overflow-hidden rounded-full', className)}
      style={{ width: size, height: size }}
    >
      <AvatarPrimitive.Image
        src={src}
        alt={alt}
        className="aspect-square h-full w-full object-cover"
        style={{ borderRadius: 'var(--radius-full)' }}
      />
      <AvatarPrimitive.Fallback
        className="flex h-full w-full items-center justify-center rounded-full text-xs font-semibold"
        style={{
          background: 'var(--brand-primary)',
          color: 'var(--primary-foreground)',
        }}
        delayMs={100}
      >
        {fallback}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
