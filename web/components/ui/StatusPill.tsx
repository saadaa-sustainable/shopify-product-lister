import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'

type Status = 'success' | 'warning' | 'error' | 'info';

/* Semantic status tints use soft backgrounds and readable foregrounds. */
const statusMap: Record<Status, { bg: string; fg: string }> = {
  success: { bg: 'var(--success-bg)', fg: 'var(--success-text)' },
  warning: { bg: 'var(--warning-bg)', fg: 'var(--warning-text)' },
  error:   { bg: 'var(--error-bg)',   fg: 'var(--error-text)' },
  info:    { bg: 'var(--info-bg)',    fg: 'var(--info-text)' },
};

const statusIcon = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
} satisfies Record<Status, typeof Info>

interface StatusPillProps {
  status: Status;
  label: string;
}

export function StatusPill({ status, label }: StatusPillProps) {
  const c = statusMap[status];
  const Icon = statusIcon[status]
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{
        background: c.bg,
        color: c.fg,
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent)',
      }}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}
