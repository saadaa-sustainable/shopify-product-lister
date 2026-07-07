type Status = 'success' | 'warning' | 'error' | 'info';

/* Reef Aurora status tints — soft -bg fills with -text foregrounds. */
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
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{
        background: c.bg,
        color: c.fg,
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      }}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
      />
      {label}
    </span>
  );
}
