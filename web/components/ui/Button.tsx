'use client';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/* ── Minimal button system — flat surfaces, quiet feedback ── */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-semibold rounded-lg ' +
    'border border-transparent bg-clip-padding shadow-none ' +
    'transition-[transform,background-color,border-color,color,opacity] duration-150 ease-[var(--ease-out)] ' +
    'disabled:cursor-not-allowed select-none ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-base)]',
  {
    variants: {
      variant: {
        primary:
          'rounded-md text-[var(--primary-foreground)] bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] ' +
          'disabled:bg-[var(--bg-muted)] disabled:text-[var(--text-tertiary)] disabled:hover:bg-[var(--bg-muted)] ' +
          'active:scale-[0.98]',
        secondary:
          'text-[var(--text-primary)] border border-[var(--border-primary)] bg-[var(--bg-white)] ' +
          'hover:bg-[var(--brand-tint)] hover:border-[var(--brand-primary)] active:scale-[0.98] ' +
          'disabled:bg-[var(--bg-muted)] disabled:text-[var(--text-tertiary)] disabled:border-[var(--border-soft)] disabled:hover:bg-[var(--bg-muted)] disabled:hover:border-[var(--border-soft)]',
        outline:
          'text-[var(--text-primary)] border border-[var(--border-primary)] bg-transparent ' +
          'hover:bg-[var(--bg-muted)] active:scale-[0.98] disabled:opacity-50 disabled:hover:bg-transparent',
        ghost:
          'text-[var(--text-secondary)] bg-transparent shadow-none ' +
          'hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] active:scale-[0.98] disabled:opacity-50 disabled:hover:bg-transparent',
        danger:
          'rounded-md text-[var(--destructive-foreground)] bg-[var(--destructive-surface)] hover:bg-[var(--error-dark)] ' +
          'disabled:bg-[var(--bg-muted)] disabled:text-[var(--text-tertiary)] disabled:hover:bg-[var(--bg-muted)] active:scale-[0.98]',
      },
      size: {
        sm: 'text-sm px-3 min-h-[44px]',
        md: 'text-sm px-5 min-h-[44px]',
        lg: 'text-base px-6 min-h-[48px]',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Legacy alias kept for source compatibility (maps to variant). */
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({
  variant = 'primary',
  size = 'md',
  loading,
  icon,
  children,
  className,
  disabled,
  ...rest
}, ref) {
  return (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && (
        <span
          className="spin"
          aria-hidden="true"
          style={{
            width: 14,
            height: 14,
            display: 'inline-block',
            border: '2px solid currentColor',
            borderTopColor: 'transparent',
            borderRadius: '50%',
          }}
        />
      )}
      {!loading && icon}
      {children}
    </button>
  );
});

export { buttonVariants };
