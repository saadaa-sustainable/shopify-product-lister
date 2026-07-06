'use client'

import { useWizard, currentStep } from '@/context/wizard'
import { motion } from 'framer-motion'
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
      {/* Desktop: horizontal bar */}
      <div
        className="hidden md:flex items-center px-6 py-3 border-b gap-0"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-soft)' }}
      >
        {STEPS.map((s, i) => (
          <div key={s.n} className="flex items-center flex-1 last:flex-none">
            <div className="flex items-center gap-2">
              <motion.div
                initial={false}
                animate={{
                  scale: s.n === cur ? 1.05 : 1,
                }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                style={
                  s.n < cur
                    ? { background: 'var(--success-alt)', color: '#fff' }
                    : s.n === cur
                    ? {
                        background: 'var(--accent-yellow)',
                        color: 'var(--text-primary)',
                        boxShadow: '0 0 0 4px rgba(240, 198, 30, 0.15)',
                      }
                    : { background: 'var(--bg-muted)', color: 'var(--text-tertiary)', border: '1px solid var(--border-mid)' }
                }
              >
                {s.n < cur ? <Check className="w-4 h-4" aria-hidden="true" /> : s.n}
              </motion.div>
              <span
                className="text-sm font-medium"
                style={{
                  color: s.n < cur ? 'var(--success-text)' : s.n === cur ? 'var(--text-primary)' : 'var(--text-tertiary)',
                  fontWeight: s.n === cur ? 600 : 400,
                }}
              >
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <motion.div
                initial={false}
                animate={{ scaleX: s.n < cur ? 1 : 0.3, opacity: s.n < cur ? 1 : 0.5 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="flex-1 mx-3 h-px origin-left"
                style={{ background: s.n < cur ? 'var(--success-alt)' : 'var(--border-mid)' }}
              />
            )}
          </div>
        ))}
      </div>

      {/* Mobile: fixed bottom pill */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-4 pb-safe">
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
          className="solid-card px-5 py-3 flex items-center justify-between"
        >
          <span className="text-xs font-medium" style={{ color: 'var(--text-tertiary)' }}>
            Step {cur} of {STEPS.length}
          </span>
          <div className="flex items-center gap-1.5">
            {STEPS.map(s => (
              <motion.div
                key={s.n}
                initial={false}
                animate={{
                  scaleX: s.n === cur ? 1 : 0.33,
                }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="rounded-full h-2 w-6"
                style={{
                  transformOrigin: 'left',
                  background: s.n === cur
                    ? 'var(--accent-yellow)'
                    : s.n < cur
                    ? 'var(--success-alt)'
                    : 'var(--border-mid)',
                }}
              />
            ))}
          </div>
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {STEPS.find(s => s.n === cur)?.label}
          </span>
        </motion.div>
      </div>
    </>
  )
}
