import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Tone = 'default' | 'success' | 'warning' | 'error' | 'info';

interface BadgeProps {
  children: ReactNode;
  className?: string;
  tone?: Tone;
}

/* Status tints are translucent in dark mode, so stack them over an opaque
   surface — badges stay legible even when overlaid on images. */
const toneStyle: Record<Exclude<Tone, 'default'>, CSSProperties> = {
  success: { background: 'linear-gradient(var(--success-bg), var(--success-bg)), var(--bg-elevated)', color: 'var(--success-text)' },
  warning: { background: 'linear-gradient(var(--warning-bg), var(--warning-bg)), var(--bg-elevated)', color: 'var(--warning-text)' },
  error:   { background: 'linear-gradient(var(--error-bg), var(--error-bg)), var(--bg-elevated)',   color: 'var(--error-text)' },
  info:    { background: 'linear-gradient(var(--info-bg), var(--info-bg)), var(--bg-elevated)',     color: 'var(--info-text)' },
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
