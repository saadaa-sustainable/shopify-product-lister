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
        <span className="text-[10px]">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div
          className="mt-2 rounded-xl border p-3 space-y-1.5"
          style={{ background: 'var(--accent-soft)', borderColor: 'rgba(99,102,241,0.2)' }}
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
