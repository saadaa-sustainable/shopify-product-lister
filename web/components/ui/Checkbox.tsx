'use client';
import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

/** Native checkbox with the shared brand accent and focus treatment. */
export function Checkbox({ label, className, style, ...rest }: CheckboxProps) {
  return (
    <label
      className={cn('inline-flex items-center gap-2 cursor-pointer min-h-[44px]', className)}
      style={style}
    >
      <input
        type="checkbox"
        {...rest}
        style={{
          width: 18,
          height: 18,
          accentColor: 'var(--brand-primary)',
          cursor: 'pointer',
        }}
      />
      {label && (
        <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>{label}</span>
      )}
    </label>
  );
}
