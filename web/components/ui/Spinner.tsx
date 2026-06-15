interface SpinnerProps {
  size?: number;
  label?: string;
}

export function Spinner({ size = 18, label = 'Loading' }: SpinnerProps) {
  return (
    <span
      className="spin"
      role="status"
      aria-label={label}
      style={{
        width: size,
        height: size,
        display: 'inline-block',
        border: '2px solid var(--border-mid)',
        borderTopColor: 'var(--accent-yellow)',
        borderRadius: '50%',
        flexShrink: 0,
      }}
    />
  );
}
