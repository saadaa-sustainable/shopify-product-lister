'use client';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/* ── Golden Hour button — brand-gradient primary (ink foreground), glass secondaries ── */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-semibold rounded-xl ' +
    'border border-transparent bg-clip-padding shadow-[var(--shadow-press)] ' +
    'transition-[transform,opacity] duration-200 ease-[var(--ease-spring)] ' +
    'disabled:opacity-50 disabled:cursor-not-allowed select-none ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-base)]',
  {
    variants: {
      variant: {
        primary:
          'text-[var(--primary-foreground)] ' +
          'bg-[linear-gradient(180deg,rgba(255,255,255,0.34),transparent_46%),linear-gradient(135deg,var(--reef-cyan)_0%,var(--reef-teal)_55%,var(--reef-emerald)_100%)] ' +
          'hover:-translate-y-px ' +
          'active:scale-[0.98]',
        secondary:
          'text-[var(--text-primary)] border border-[var(--glass-border)] ' +
          'bg-[linear-gradient(180deg,var(--glass-highlight),transparent_52%),var(--glass-bg)] backdrop-blur-md ' +
          'hover:bg-[var(--accent-warm-tint)] hover:border-[var(--reef-teal)] active:scale-[0.98]',
        outline:
          'text-[var(--text-primary)] border border-[var(--border-primary)] bg-[linear-gradient(180deg,var(--glass-highlight),transparent_54%)] shadow-none ' +
          'hover:bg-[var(--accent-warm-tint)] hover:border-[var(--reef-teal)] active:scale-[0.98]',
        ghost:
          'text-[var(--text-secondary)] bg-transparent shadow-none ' +
          'hover:bg-[var(--accent-warm-tint)] hover:text-[var(--text-primary)] active:scale-[0.98]',
        danger:
          'text-white ' +
          'bg-[linear-gradient(180deg,rgba(255,255,255,0.20),transparent_46%),linear-gradient(135deg,#EF4444,#DC2626)] ' +
          'hover:-translate-y-px active:scale-[0.98]',
      },
      size: {
        sm: 'text-sm px-3 min-h-[36px]',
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
