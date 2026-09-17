'use client';

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** Native keyboard/disabled semantics with a lightweight, spring-eased thumb. */
export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || 'Toggle setting'}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className="group rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--space-2)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        minHeight: 44,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 42,
          height: 24,
          borderRadius: 'var(--radius-full)',
          position: 'relative',
          background: checked
            ? 'var(--brand-primary)'
            : 'var(--border-mid)',
          transition: 'background-color var(--dur-base) ease',
          boxShadow: 'none',
          display: 'inline-block',
          flexShrink: 0,
        }}
      >
        <span
          className="group-active:scale-95"
          style={{
            position: 'absolute',
            top: 2,
            left: 2,
            width: 20,
            height: 20,
            borderRadius: '50%',
            background: 'var(--bg-white)',
            transform: checked ? 'translateX(18px)' : 'translateX(0)',
            transition: 'transform var(--dur-base) var(--ease-spring)',
            boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
          }}
        />
      </span>
      {label && <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>{label}</span>}
    </button>
  );
}
