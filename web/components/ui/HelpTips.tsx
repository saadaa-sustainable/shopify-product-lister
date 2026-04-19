'use client'

import { useState } from 'react'

interface Tip {
  icon: string
  text: string
}

interface Props {
  tips: Tip[]
  label?: string
}

export default function HelpTips({ tips, label = 'How to use' }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <div className="mt-3">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 text-xs font-medium transition hover:opacity-70"
        style={{ color: 'var(--accent)' }}
      >
        <span className="w-4 h-4 rounded-full border flex items-center justify-center text-[10px] font-bold flex-shrink-0"
          style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}>
          ?
        </span>
        {label}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3 transition-transform duration-200" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </button>

      {open && (
        <div
          className="mt-2 rounded-xl border p-3 space-y-1.5 animate-in"
          style={{ background: 'var(--accent-soft)', borderColor: 'rgba(146,64,14,0.18)' }}
        >
          {tips.map((tip, i) => (
            <div key={i} className="flex items-start gap-2 text-xs" style={{ color: 'var(--text2)' }}>
              <span className="flex-shrink-0">{tip.icon}</span>
              <span>{tip.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
