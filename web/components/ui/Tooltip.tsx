'use client';
import type { ReactNode } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from '@/lib/utils';

interface TooltipProps {
  label: string;
  children: ReactNode;
  /** side override (defaults to top) */
  side?: 'top' | 'right' | 'bottom' | 'left';
}

/**
 * Radix tooltip. Renders a glassy dark pill on hover/focus with proper
 * positioning, escape, and aria-describedby wiring.
 */
export function Tooltip({ label, children, side = 'top' }: TooltipProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={200}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>
          <span className="inline-flex">{children}</span>
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={6}
            className={cn(
              'z-[70] px-2.5 py-1 rounded-md text-xs font-medium select-none',
              'animate-in fade-in zoom-in-95',
            )}
            style={{
              background: 'var(--text-primary)',
              color: 'var(--bg-base)',
              boxShadow: 'var(--shadow-md)',
              maxWidth: 240,
            }}
          >
            {label}
            <TooltipPrimitive.Arrow
              style={{ fill: 'var(--text-primary)' }}
              width={10}
              height={6}
            />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
