'use client';

import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef, ComponentRef } from 'react';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import { cn } from '@/lib/utils';

interface SeparatorProps extends ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root> {
  /** Brand-gradient hairline instead of the default soft border. */
  gradient?: boolean;
}

/**
 * Thin rule on var(--border-soft), with an optional Reef brand-gradient variant.
 */
export const Separator = forwardRef<ComponentRef<typeof SeparatorPrimitive.Root>, SeparatorProps>(
  function Separator({ className, orientation = 'horizontal', decorative = true, gradient = false, ...props }, ref) {
    return (
      <SeparatorPrimitive.Root
        ref={ref}
        decorative={decorative}
        orientation={orientation}
        className={cn(
          'shrink-0',
          orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px self-stretch',
          gradient
            ? orientation === 'horizontal'
              ? 'bg-[linear-gradient(90deg,transparent,var(--reef-cyan),var(--reef-teal),var(--reef-emerald),transparent)] opacity-70'
              : 'bg-[linear-gradient(180deg,transparent,var(--reef-cyan),var(--reef-teal),var(--reef-emerald),transparent)] opacity-70'
            : 'bg-[var(--border-soft)]',
          className,
        )}
        {...props}
      />
    );
  },
);
