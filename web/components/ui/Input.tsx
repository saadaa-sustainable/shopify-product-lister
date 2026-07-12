'use client';
import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, style, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn('input', className)}
      aria-invalid={invalid || undefined}
      style={invalid ? { borderColor: 'var(--error-text)', boxShadow: '0 0 0 3px color-mix(in srgb, var(--error-text) 14%, transparent)', ...style } : style}
      {...rest}
    />
  );
});
