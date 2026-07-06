'use client'

import { useWizard, currentStep } from '@/context/wizard'
import { motion } from 'framer-motion'
import { IconCheck } from '@/components/ui/icons'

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
      {/* Desktop: instrument rail */}
      <div
        className="hidden md:flex items-center px-6 py-3 border-b gap-0 max-w-[1280px] mx-auto w-full"
        style={{ borderColor: 'var(--border-soft)' }}
      >
        {STEPS.map((s, i) => (
          <div key={s.n} className="flex items-center flex-1 last:flex-none">
            <div className="flex items-center gap-2.5">
              <motion.div
                initial={false}
                animate={{ scale: s.n === cur ? 1.06 : 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                className="w-8 h-8 rounded-lg flex items-center justify-center mono-num text-xs font-bold flex-shrink-0"
                style={
                  s.n < cur
                    ? { background: 'var(--success-bg)', color: 'var(--success-text)', border: '1px solid transparent' }
                    : s.n === cur
                    ? {
                        background: 'var(--accent)',
                        color: 'var(--on-accent)',
                        border: '1px solid transparent',
                        boxShadow: '0 0 0 4px var(--accent-soft), 0 4px 14px var(--accent-shadow)',
                      }
                    : { background: 'var(--bg-muted)', color: 'var(--text-tertiary)', border: '1px solid var(--border-mid)' }
                }
              >
                {s.n < cur ? <IconCheck size={14} /> : String(s.n).padStart(2, '0')}
              </motion.div>
              <div className="leading-tight">
                <p className="microlabel">step {String(s.n).padStart(2, '0')}</p>
                <span
                  className="text-sm"
                  style={{
                    color: s.n < cur ? 'var(--success-text)' : s.n === cur ? 'var(--text-primary)' : 'var(--text-tertiary)',
                    fontWeight: s.n === cur ? 600 : 450,
                  }}
                >
                  {s.label}
                </span>
              </div>
            </div>
            {i < STEPS.length - 1 && (
              <div className="flex-1 mx-4 h-px relative" style={{ background: 'var(--border-mid)' }}>
                <motion.div
                  initial={false}
                  animate={{ scaleX: s.n < cur ? 1 : 0 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 origin-left"
                  style={{
                    background: 'linear-gradient(90deg, var(--success-mid), var(--accent))',
                    boxShadow: '0 0 8px var(--accent-shadow)',
                  }}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Mobile: fixed bottom instrument pill */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 px-4 pb-safe pb-4" style={{ zIndex: 'var(--z-stepper)' as unknown as number }}>
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30, delay: 0.15 }}
          className="glass-card px-5 py-3 flex items-center justify-between"
        >
          <span className="microlabel">
            {String(cur).padStart(2, '0')} / {String(STEPS.length).padStart(2, '0')}
          </span>
          <div className="flex items-center gap-1.5">
            {STEPS.map(s => (
              <motion.div
                key={s.n}
                initial={false}
                animate={{ width: s.n === cur ? 24 : 8 }}
                transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                className="rounded-full h-2"
                style={{
                  background: s.n === cur
                    ? 'var(--accent)'
                    : s.n < cur
                    ? 'var(--success-alt)'
                    : 'var(--border-mid)',
                  boxShadow: s.n === cur ? '0 0 8px var(--accent-shadow)' : 'none',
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
