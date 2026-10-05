'use client'

import { useWizard, currentStep } from '@/context/wizard'

const STEPS = ['Upload', 'Validate', 'Publish', 'Results']
/** Station centres in the 384-wide viewBox — the centres of four equal columns, so the
 *  HTML labels below (a 4-column grid) sit exactly under them at any width. */
const XS = [48, 144, 240, 336]

/** Upload journey: four stations on a dotted track, the done part drawn yellow → green and a
 *  small receipt that rides to the current step. Progress comes from the wizard state. */
export default function Stepper() {
  const { state } = useWizard()
  const cur = currentStep(state)
  const idx = cur - 1

  return (
    <section
      aria-label={`Upload progress: step ${cur} of ${STEPS.length}, ${STEPS[idx]}`}
      className="rounded-[18px] border border-dashed border-[var(--k-hero-line)] bg-[radial-gradient(120%_140%_at_50%_0%,var(--k-cream-3),var(--k-cream-4)_70%)] px-[10px] pb-3 pt-1"
    >
      <div className="mx-auto max-w-[560px]">
        <svg viewBox="0 14 384 52" className="block h-auto w-full" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="up-jn" x1="0" x2="1"><stop offset="0" stopColor="#F0C61E" /><stop offset="1" stopColor="#4F7C4D" /></linearGradient>
          </defs>
          <path d={`M${XS[0]} 50H${XS[3]}`} stroke="var(--k-ring-tick)" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="0.1 8" />
          {idx > 0 && <path d={`M${XS[0]} 50H${XS[idx]}`} stroke="url(#up-jn)" strokeWidth="4.4" strokeLinecap="round" />}
          {XS.map((x, i) => {
            const done = i < idx, now = i === idx
            return (
              <g key={x}>
                {now && <circle cx={x} cy="50" r="15" fill="#F0C61E" opacity=".22" />}
                <circle cx={x} cy="50" r={now ? 12 : 11}
                  fill={done ? 'var(--k-green)' : now ? 'var(--k-paper)' : 'var(--k-chip-bg)'}
                  stroke={done ? 'var(--k-green)' : now ? 'var(--k-ink)' : 'var(--k-line-hover)'}
                  strokeWidth={now ? 3 : 2} strokeDasharray={done || now ? undefined : '3 3'} />
                {done
                  ? <path d={`M${x - 4.6} 50.4l3.2 3.2 6-6.6`} stroke="#FFFDF9" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                  : <text x={x} y="54.2" textAnchor="middle" fontSize="11.5" fontWeight="800" fill="var(--k-ink)">{i + 1}</text>}
              </g>
            )
          })}
          {/* The receipt rides above the current station; it moves only when the step changes. */}
          <g className="transition-transform duration-[900ms] ease-[cubic-bezier(.5,0,.2,1)] motion-reduce:transition-none" style={{ transform: `translate(${XS[idx] - 9}px, 15px)` }}>
            <path d="M1 3.5a2.5 2.5 0 0 1 2.5-2.5h11a2.5 2.5 0 0 1 2.5 2.5V16l-2.7-1.8-2.7 1.8-2.7-1.8-2.7 1.8-2.7-1.8L1 16z" fill="#FFF3C4" stroke="#161513" strokeWidth="1.4" />
            <path d="M5 6h8M5 10h5" stroke="#4F7C4D" strokeWidth="1.7" strokeLinecap="round" />
          </g>
        </svg>
        <ol className="m-0 grid list-none grid-cols-4 p-0">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === idx ? 'step' : undefined}
              className={`text-center text-[12.5px] font-extrabold ${i <= idx ? 'text-[var(--k-ink)]' : 'text-[var(--k-mute-2)]'}`}>
              {label}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
