import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, hint, action }: EmptyStateProps) {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: 'var(--space-12) var(--space-4)',
        color: 'var(--text-secondary)',
      }}
    >
      {icon && (
        <div
          style={{
            marginBottom: 'var(--space-3)',
            lineHeight: 1,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 56,
            height: 56,
            borderRadius: 'var(--radius-full)',
            background: 'var(--accent-warm-tint)',
            border: '1px solid var(--glass-border)',
          }}
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 'var(--space-1)', fontSize: 'var(--text-base)' }}>
        {title}
      </div>
      {hint && <div style={{ fontSize: 'var(--text-sm)' }}>{hint}</div>}
      {action && <div style={{ marginTop: 'var(--space-4)' }}>{action}</div>}
    </div>
  );
}
