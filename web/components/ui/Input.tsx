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
      style={invalid ? { borderColor: 'var(--error-text)', boxShadow: '0 0 0 3px rgba(220,38,38,0.14)', ...style } : style}
      {...rest}
    />
  );
});
