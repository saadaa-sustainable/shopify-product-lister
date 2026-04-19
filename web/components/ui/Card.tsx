import { ReactNode } from 'react'

interface Props {
  icon: string
  title: string
  subtitle?: string
  children: ReactNode
  accent?: boolean
}

export default function Card({ icon, title, subtitle, children, accent }: Props) {
  return (
    <div
      className="rounded-2xl border"
      style={{
        background: 'var(--surface)',
        borderColor: accent ? 'rgba(99,102,241,0.35)' : 'var(--border)',
        boxShadow: accent ? '0 0 0 1px rgba(99,102,241,0.1), var(--shadow-md)' : 'var(--shadow-sm)',
      }}
    >
      {/* Card header strip */}
      <div
        className="flex items-center gap-3 px-5 md:px-6 py-4 border-b"
        style={{ borderColor: 'var(--border)' }}
      >
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
          style={{ background: 'var(--accent-soft)', border: '1px solid rgba(99,102,241,0.2)' }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <h2 className="font-bold text-sm md:text-base leading-tight" style={{ color: 'var(--text)' }}>
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text3)' }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Card body */}
      <div className="p-5 md:p-6">
        {children}
      </div>
    </div>
  )
}
