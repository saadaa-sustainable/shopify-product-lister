'use client';
import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = '', invalid, style, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      className={`input ${className}`}
      style={invalid ? { borderColor: 'var(--error-text)', ...style } : style}
      {...rest}
    />
  );
});
