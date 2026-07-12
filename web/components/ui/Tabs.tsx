'use client';
import { useId, type ReactNode } from 'react';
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
 * Segmented mode switch preserving the v1 `tabs/active/onChange` API.
 * This intentionally uses pressed-button semantics because callers render
 * their content outside this component rather than as tab panels.
 */
export function Tabs<T extends string>({ tabs, active, onChange }: TabsProps<T>) {
  const uid = useId();
  return (
    <div
      role="group"
      aria-label="View mode"
      className="inline-flex gap-1 p-1 rounded-xl shadow-none"
      style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-soft)' }}
    >
        {tabs.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(t.id)}
              className={cn(
                // `isolate` scopes the -z-10 pill to this button's stacking context —
                // without it the pill paints behind the container's bg (invisible in dark mode).
                'relative isolate px-3.5 py-2 rounded-lg text-sm font-semibold min-h-[44px]',
                'transition-[transform,opacity] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
              )}
              style={{ color: isActive ? 'var(--primary-foreground)' : 'var(--text-secondary)' }}
            >
              {isActive && (
                <motion.span
                  layoutId={`mode-bg-${uid}`}
                  className="absolute inset-0 rounded-lg -z-10"
                  style={{ background: 'var(--brand-primary)' }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                />
              )}
              {t.label}
            </button>
          );
        })}
    </div>
  );
}
