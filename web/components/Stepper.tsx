'use client'

import { useWizard, currentStep } from '@/context/wizard'
import { motion } from 'framer-motion'
import { springSoft, springSnappy } from '@/lib/motion'
import { Check } from 'lucide-react'

const STEPS = [
  { n: 1, label: 'Upload' },
  { n: 2, label: 'Validate' },
  { n: 3, label: 'Publish' },
  { n: 4, label: 'Results' },
]

export default function Stepper() {
  const { state } = useWizard()
  const cur = currentStep(state)

  return (
    <>
      {/* Desktop: horizontal progress bar */}
      <ol
        aria-label="Upload progress"
        className="hidden md:flex items-center px-6 py-3 border-b gap-0"
        style={{
          background: 'var(--bg-white)',
          borderColor: 'var(--border-primary)',
        }}
      >
        {STEPS.map((s, i) => (
          <li key={s.n} aria-current={s.n === cur ? 'step' : undefined} className="flex items-center flex-1 last:flex-none">
            <div className="flex items-center gap-2">
              <div className="relative flex-shrink-0">
                {/* Active ring glides between steps without overshoot. */}
                {s.n === cur && (
                  <motion.span
                    layoutId="stepper-active-ring"
                    transition={springSnappy}
                    className="absolute -inset-1 rounded-full"
                    style={{
                      boxShadow: '0 0 0 2px var(--brand-primary)',
                    }}
                    aria-hidden="true"
                  />
                )}
                <motion.div
                  initial={false}
                  animate={{ scale: s.n === cur ? 1.05 : 1 }}
                  transition={springSoft}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold tabular-nums"
                  style={
                    s.n < cur
                      ? {
                          background: 'var(--brand-primary)',
                          color: 'var(--primary-foreground)',
                        }
                      : s.n === cur
                      ? {
                          background: 'var(--brand-primary)',
                          color: 'var(--primary-foreground)',
                        }
                      : {
                          background: 'var(--bg-muted)',
                          color: 'var(--text-tertiary)',
                          border: '1px solid var(--border-mid)',
                        }
                  }
                >
                  {s.n < cur ? <Check className="w-4 h-4" aria-hidden="true" /> : s.n}
                </motion.div>
              </div>
              <span
                className="text-sm font-medium"
                style={{
                  color: s.n < cur ? 'var(--text-secondary)' : s.n === cur ? 'var(--text-primary)' : 'var(--text-tertiary)',
                  fontWeight: s.n === cur ? 600 : 400,
                }}
              >
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div
                className="flex-1 mx-3 h-[3px] rounded-full overflow-hidden"
                style={{ background: 'var(--border-mid)' }}
              >
                <motion.div
                  initial={false}
                  animate={{ scaleX: s.n < cur ? 1 : 0 }}
                  transition={springSoft}
                  className="h-full w-full origin-left rounded-full brand-gradient"
                />
              </div>
            )}
          </li>
        ))}
      </ol>

      {/* Mobile: compact progress shelf below the app header. */}
      <div className="md:hidden px-4 py-2.5" role="status" aria-live="polite" aria-atomic="true">
        <motion.div
          initial={{ y: 6, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={springSoft}
          className="flex items-center justify-between gap-3"
        >
          <span className="text-xs font-medium tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
            Step {cur} of {STEPS.length}
          </span>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {STEPS.map(s => (
              <motion.div
                key={s.n}
                initial={false}
                animate={{ scaleX: s.n === cur ? 1 : 0.33 }}
                transition={springSoft}
                className={`rounded-full h-2 w-6 ${s.n === cur ? 'brand-gradient' : ''}`}
                style={{
                  transformOrigin: 'left',
                  background:
                    s.n === cur
                      ? undefined
                      : s.n < cur
                      ? 'var(--brand-primary)'
                      : 'var(--border-mid)',
                  boxShadow: 'none',
                }}
              />
            ))}
          </div>
          <span className="text-sm font-semibold font-display" style={{ color: 'var(--text-primary)' }}>
            {STEPS.find(s => s.n === cur)?.label}
          </span>
        </motion.div>
      </div>
    </>
  )
}
