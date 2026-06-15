type Status = 'success' | 'warning' | 'error' | 'info';

const statusMap: Record<Status, { bg: string; fg: string }> = {
  success: { bg: 'var(--success-bg)', fg: 'var(--success-text)' },
  warning: { bg: 'var(--warning-bg)', fg: 'var(--warning-text)' },
  error:   { bg: 'var(--error-bg)',   fg: 'var(--error-text)' },
  info:    { bg: 'var(--info-bg)',    fg: 'var(--info-text)' },
};

interface StatusPillProps {
  status: Status;
  label: string;
}

export function StatusPill({ status, label }: StatusPillProps) {
  const c = statusMap[status];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--space-1)',
        padding: '4px 10px',
        borderRadius: 'var(--radius-full)',
        background: c.bg,
        color: c.fg,
        fontSize: 'var(--text-xs)',
        fontWeight: 600,
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', flexShrink: 0 }}
      />
      {label}
    </span>
  );
}
