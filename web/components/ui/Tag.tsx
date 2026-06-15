import type { ReactNode } from 'react';

type Tone = 'default' | 'success' | 'warning' | 'error' | 'info';

const toneClass: Record<Tone, string> = {
  default: 'tag',
  success: 'tag tag-success',
  warning: 'tag tag-warning',
  error: 'tag tag-error',
  info: 'tag tag-info',
};

interface TagProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}

export function Tag({ tone = 'default', children, className = '' }: TagProps) {
  return <span className={`${toneClass[tone]} ${className}`}>{children}</span>;
}
