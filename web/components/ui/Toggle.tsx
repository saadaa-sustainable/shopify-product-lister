'use client';

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** Brand-gradient toggle switch. Spring-eased thumb slide. */
export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <label
      onClick={() => !disabled && onChange(!checked)}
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
        role="switch"
        aria-checked={checked}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onChange(!checked);
          }
        }}
        style={{
          width: 42,
          height: 24,
          borderRadius: 'var(--radius-full)',
          position: 'relative',
          background: checked
            ? 'linear-gradient(135deg, var(--reef-cyan), var(--reef-teal))'
            : 'var(--border-mid)',
          boxShadow: checked ? '0 2px 10px rgba(212,160,23,0.35)' : 'none',
          transition: 'background var(--dur-base) var(--ease-spring), box-shadow var(--dur-base) var(--ease-out)',
          display: 'inline-block',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: checked ? 20 : 2,
            width: 20,
            height: 20,
            borderRadius: '50%',
            background: 'var(--bg-white)',
            transition: 'left var(--dur-base) var(--ease-spring)',
            boxShadow: 'var(--shadow-sm)',
          }}
        />
      </span>
      {label && <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>{label}</span>}
    </label>
  );
}
