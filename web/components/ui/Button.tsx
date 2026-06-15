'use client';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

const base =
  'inline-flex items-center justify-center gap-2 font-semibold rounded-xl ' +
  'transition-all disabled:opacity-50 disabled:cursor-not-allowed';

const variantClass: Record<Variant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-secondary',
};

const sizes: Record<Size, string> = {
  sm: 'text-sm px-3 min-h-[36px]',
  md: 'text-sm px-5 min-h-[44px]',
  lg: 'text-base px-6 min-h-[48px]',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({
  variant = 'primary',
  size = 'md',
  loading,
  icon,
  children,
  className = '',
  disabled,
  style,
  ...rest
}, ref) {
  const dangerStyle =
    variant === 'danger'
      ? { background: 'var(--error-bg)', color: 'var(--error-text)', border: '1px solid transparent' }
      : undefined;
  return (
    <button
      ref={ref}
      className={`${base} ${variantClass[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      style={{ ...dangerStyle, ...style }}
      {...rest}
    >
      {loading && (
        <span
          className="spin"
          aria-hidden="true"
          style={{ width: 14, height: 14, display: 'inline-block', border: '2px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%' }}
        />
      )}
      {!loading && icon}
      {children}
    </button>
  );
});
