'use client';
import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';

interface Tab<T extends string> {
  id: T;
  label: ReactNode;
}

interface TabsProps<T extends string> {
  tabs: Tab<T>[];
  active: T;
  onChange: (id: T) => void;
}

export function Tabs<T extends string>({ tabs, active, onChange }: TabsProps<T>) {
  const uid = useId();
  return (
    <div
      role="tablist"
      style={{
        display: 'inline-flex',
        gap: 'var(--space-1)',
        background: 'var(--bg-muted)',
        padding: 'var(--space-1)',
        borderRadius: 'var(--radius-md)',
      }}
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          onClick={() => onChange(t.id)}
          style={{
            position: 'relative',
            padding: 'var(--space-2) 14px',
            borderRadius: 'var(--radius-sm)',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            fontSize: 'var(--text-sm)',
            fontWeight: 600,
            color: active === t.id ? 'var(--text-primary)' : 'var(--text-secondary)',
            minHeight: 44,
            transition: 'color var(--dur-fast) var(--ease-out)',
          }}
        >
          {active === t.id && (
            <motion.span
              layoutId={`tab-bg-${uid}`}
              style={{
                position: 'absolute',
                inset: 0,
                background: 'var(--bg-white)',
                borderRadius: 'var(--radius-sm)',
                boxShadow: 'var(--shadow-xs)',
                zIndex: -1,
              }}
            />
          )}
          {t.label}
        </button>
      ))}
    </div>
  );
}
