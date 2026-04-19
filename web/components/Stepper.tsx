'use client'

import { useWizard, currentStep } from '@/context/wizard'

function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
      <polyline points="17 8 12 3 7 8"/>
      <line x1="12" y1="3" x2="12" y2="15"/>
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
      <circle cx="11" cy="11" r="8"/>
      <line x1="21" y1="21" x2="16.65" y2="16.65"/>
    </svg>
  )
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
      <line x1="22" y1="2" x2="11" y2="13"/>
      <polygon points="22 2 15 22 11 13 2 9 22 2"/>
    </svg>
  )
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
      <line x1="18" y1="20" x2="18" y2="10"/>
      <line x1="12" y1="20" x2="12" y2="4"/>
      <line x1="6" y1="20" x2="6" y2="14"/>
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
      <polyline points="20 6 9 17 4 12"/>
    </svg>
  )
}

const STEPS = [
  { n: 1, label: 'Upload',   Icon: UploadIcon },
  { n: 2, label: 'Validate', Icon: SearchIcon },
  { n: 3, label: 'Publish',  Icon: SendIcon   },
  { n: 4, label: 'Results',  Icon: ChartIcon  },
]

export default function Stepper() {
  const { state } = useWizard()
  const cur = currentStep(state)

  return (
    <>
      {/* Desktop: horizontal bar */}
      <div
        className="hidden md:flex items-center px-6 py-3 border-b gap-0"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        {STEPS.map((s, i) => (
          <div key={s.n} className="flex items-center flex-1 last:flex-none">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center transition-all duration-300 flex-shrink-0"
                style={
                  s.n < cur
                    ? { background: 'var(--success)', color: '#fff', boxShadow: '0 0 0 3px rgba(5,150,105,0.18)' }
                    : s.n === cur
                    ? { background: 'var(--accent)', color: '#fff', boxShadow: '0 0 0 4px var(--accent-soft)' }
                    : { background: 'var(--surface2)', color: 'var(--text3)', border: '1px solid var(--border2)' }
                }
              >
                {s.n < cur ? <CheckIcon /> : <s.Icon />}
              </div>
              <span
                className="text-sm transition-all duration-200"
                style={{
                  color: s.n < cur ? 'var(--success)' : s.n === cur ? 'var(--text)' : 'var(--text3)',
                  fontWeight: s.n === cur ? 600 : 400,
                }}
              >
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div
                className="flex-1 mx-3 h-px transition-all duration-500"
                style={{ background: s.n < cur ? 'var(--success)' : 'var(--border)' }}
              />
            )}
          </div>
        ))}
      </div>

      {/* Mobile: fixed bottom pill */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-4 pb-4">
        <div
          className="rounded-2xl px-5 py-3 flex items-center justify-between border"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--border2)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <span className="text-xs font-medium" style={{ color: 'var(--text3)' }}>
            Step {cur} of {STEPS.length}
          </span>
          <div className="flex items-center gap-1.5">
            {STEPS.map(s => (
              <div
                key={s.n}
                className="rounded-full transition-all duration-300"
                style={
                  s.n === cur
                    ? { width: 24, height: 8, background: 'var(--accent)' }
                    : s.n < cur
                    ? { width: 8, height: 8, background: 'var(--success)' }
                    : { width: 8, height: 8, background: 'var(--border2)' }
                }
              />
            ))}
          </div>
          <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            {STEPS.find(s => s.n === cur)?.label}
          </span>
        </div>
      </div>
    </>
  )
}
