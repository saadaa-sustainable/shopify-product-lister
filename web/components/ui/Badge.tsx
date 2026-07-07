import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Tone = 'default' | 'success' | 'warning' | 'error' | 'info';

interface BadgeProps {
  children: ReactNode;
  className?: string;
  tone?: Tone;
}

const toneStyle: Record<Exclude<Tone, 'default'>, CSSProperties> = {
  success: { background: 'var(--success-bg)', color: 'var(--success-text)' },
  warning: { background: 'var(--warning-bg)', color: 'var(--warning-text)' },
  error:   { background: 'var(--error-bg)',   color: 'var(--error-text)' },
  info:    { background: 'var(--info-bg)',     color: 'var(--info-text)' },
};

export function Badge({ children, className, tone = 'default' }: BadgeProps) {
  if (tone === 'default') {
    return <span className={cn('badge badge-yellow', className)}>{children}</span>;
  }
  return (
    <span className={cn('badge', className)} style={toneStyle[tone]}>
      {children}
    </span>
  );
}
