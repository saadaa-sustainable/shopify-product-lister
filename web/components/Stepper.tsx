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
      {/* Desktop: horizontal bar — glass surface over the aurora field */}
      <div
        className="hidden md:flex items-center px-6 py-3 border-b gap-0"
        style={{
          background: 'var(--glass-bg)',
          borderColor: 'var(--glass-border)',
          backdropFilter: 'blur(var(--glass-blur)) saturate(140%)',
          WebkitBackdropFilter: 'blur(var(--glass-blur)) saturate(140%)',
        }}
      >
        {STEPS.map((s, i) => (
          <div key={s.n} className="flex items-center flex-1 last:flex-none">
            <div className="flex items-center gap-2">
              <div className="relative flex-shrink-0">
                {/* Active ring — layoutId lets it glide between steps */}
                {s.n === cur && (
                  <motion.span
                    layoutId="stepper-active-ring"
                    transition={springSnappy}
                    className="absolute -inset-1 rounded-full"
                    style={{
                      boxShadow:
                        '0 0 0 2px var(--reef-cyan), 0 0 18px color-mix(in srgb, var(--reef-cyan) 50%, transparent)',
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
                          background: 'linear-gradient(135deg, var(--reef-teal), var(--reef-emerald))',
                          color: 'var(--primary-foreground)',
                        }
                      : s.n === cur
                      ? {
                          background:
                            'linear-gradient(135deg, var(--reef-cyan), var(--reef-teal), var(--reef-emerald))',
                          color: 'var(--primary-foreground)',
                          boxShadow: 'var(--shadow-glow)',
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
                  color: s.n < cur ? 'var(--success-text)' : s.n === cur ? 'var(--text-primary)' : 'var(--text-tertiary)',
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
                {/* Gradient progress fill — springs open as steps complete */}
                <motion.div
                  initial={false}
                  animate={{ scaleX: s.n < cur ? 1 : 0 }}
                  transition={springSoft}
                  className="h-full w-full origin-left rounded-full brand-gradient"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Mobile: fixed bottom pill */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-4 pb-safe">
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ ...springSoft, delay: 0.2 }}
          className="glass-card px-5 py-3 flex items-center justify-between"
        >
          <span className="text-xs font-medium tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
            Step {cur} of {STEPS.length}
          </span>
          <div className="flex items-center gap-1.5">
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
                      ? 'var(--reef-emerald)'
                      : 'var(--border-mid)',
                  boxShadow:
                    s.n === cur
                      ? '0 0 8px color-mix(in srgb, var(--reef-cyan) 55%, transparent)'
                      : 'none',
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
