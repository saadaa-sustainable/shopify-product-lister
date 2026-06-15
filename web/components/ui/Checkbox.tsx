'use client';
import type { InputHTMLAttributes } from 'react';

interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function Checkbox({ label, ...rest }: CheckboxProps) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer', minHeight: 44 }}>
      <input
        type="checkbox"
        {...rest}
        style={{ width: 18, height: 18, accentColor: 'var(--accent-yellow)', cursor: 'pointer' }}
      />
      {label && (
        <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>{label}</span>
      )}
    </label>
  );
}
