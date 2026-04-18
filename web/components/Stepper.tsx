'use client'

import { useWizard, currentStep } from '@/context/wizard'

const STEPS = [
  { n: 1, label: 'Upload',   icon: '📄' },
  { n: 2, label: 'Validate', icon: '🔍' },
  { n: 3, label: 'Publish',  icon: '🚀' },
  { n: 4, label: 'Results',  icon: '📊' },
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
            <div className="flex items-center gap-2">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-200 flex-shrink-0"
                style={
                  s.n < cur
                    ? { background: '#10b981', color: '#fff' }
                    : s.n === cur
                    ? {
                        background: 'var(--accent)',
                        color: '#fff',
                        boxShadow: '0 0 0 4px var(--accent-soft)',
                      }
                    : { background: 'var(--surface2)', color: 'var(--text3)', border: '1px solid var(--border2)' }
                }
              >
                {s.n < cur ? '✓' : s.n}
              </div>
              <span
                className="text-sm font-medium"
                style={{
                  color: s.n < cur ? '#10b981' : s.n === cur ? 'var(--text)' : 'var(--text3)',
                  fontWeight: s.n === cur ? 600 : 400,
                }}
              >
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className="flex-1 mx-3 h-px transition-all duration-300"
                style={{ background: s.n < cur ? '#10b981' : 'var(--border)' }}
              />
            )}
          </div>
        ))}
      </div>

      {/* Mobile: fixed bottom pill */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-4 pb-safe pb-4">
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
                    ? { width: 8, height: 8, background: '#10b981' }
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
