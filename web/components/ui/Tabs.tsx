'use client';
import { useId, type ReactNode } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

interface Tab<T extends string> {
  id: T;
  label: ReactNode;
}

interface TabsProps<T extends string> {
  tabs: Tab<T>[];
  active: T;
  onChange: (id: T) => void;
}

/**
 * Radix Tabs (single tablist) preserving the v1 `tabs/active/onChange` API.
 * The active indicator is a brand-gradient pill animated via layoutId.
 */
export function Tabs<T extends string>({ tabs, active, onChange }: TabsProps<T>) {
  const uid = useId();
  return (
    <TabsPrimitive.Root value={active} onValueChange={(v) => onChange(v as T)} asChild>
      <TabsPrimitive.List
        className="inline-flex gap-1 p-1 rounded-2xl shadow-[var(--shadow-xs)]"
        style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-soft)' }}
        // Loop is handled by Radix; key activation default is automatic.
      >
        {tabs.map((t) => {
          const isActive = active === t.id;
          return (
            <TabsPrimitive.Trigger key={t.id} value={t.id} asChild>
              <button
                className={cn(
                  'relative px-3.5 py-2 rounded-xl text-sm font-semibold min-h-[44px]',
                  'transition-[transform,opacity] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                )}
                style={{
                  color: isActive ? 'var(--primary-foreground)' : 'var(--text-secondary)',
                }}
              >
                {isActive && (
                  <motion.span
                    layoutId={`tab-bg-${uid}`}
                    className="absolute inset-0 rounded-xl -z-10"
                    style={{
                      background: 'linear-gradient(135deg, var(--reef-cyan), var(--reef-teal))',
                      boxShadow: '0 2px 10px rgba(212,160,23,0.32)',
                    }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                  />
                )}
                {t.label}
              </button>
            </TabsPrimitive.Trigger>
          );
        })}
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}
