'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { useWizard, currentStep } from '@/context/wizard'
import StepUpload from '@/components/steps/StepUpload'
import Stepper from '@/components/Stepper'
import { Glyph, IdChip, PageHero, StickyTabs } from '@/components/kit'
import type { UploadRun } from '@/lib/upload-history'
import type { LiveUploadProduct } from '@/app/api/shopify/upload-history/route'

// Steps 2–4 are gated behind progress; only Step 1 paints first. Defer their
// trees off the initial dashboard chunk.
const StepValidate = dynamic(() => import('@/components/steps/StepValidate'))
const StepUploadShopify = dynamic(() => import('@/components/steps/StepUploadShopify'))
const StepResults = dynamic(() => import('@/components/steps/StepResults'))
// Past uploads, below the wizard — useful at every step, so it is not gated on progress.
const UploadHistory = dynamic(() => import('@/components/steps/UploadHistory').then(m => m.UploadHistory))

const STEP_LABELS = ['Upload spreadsheet', 'Validate products', 'Publish to Shopify', 'Upload results']
const TAB_LABELS = ['Upload', 'Validate', 'Publish', 'Results']

type Past = { history: UploadRun[]; products: Record<string, LiveUploadProduct> }

const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
const ROW_TONE: Record<string, string> = { success: 'var(--k-green)', partial: 'var(--k-tone-amber)', error: 'var(--k-rust)', skipped: 'var(--k-mute-2)' }

/** Hero art: the newest upload as a receipt — real file, counts, one bar per row, and its first products with their live photos. */
function LastUpload({ history, products }: Past) {
  const run = history.reduce<UploadRun | null>((a, r) => (!a || new Date(r.ts) > new Date(a.ts) ? r : a), null)
  if (!run) return null
  const clean = run.rows ? Math.round((run.created / run.rows) * 100) : 0
  const shown = [...run.products].sort((a, b) => Number(!!products[b.id]?.image) - Number(!!products[a.id]?.image)).slice(0, 3)
  const tiles = [
    { n: run.created, l: 'created', on: run.created > 0 },
    { n: run.partial, l: 'partial', on: false },
    { n: run.failed, l: 'failed', on: false },
  ]
  return (
    <div className="ml-auto w-full max-w-[420px] overflow-hidden rounded-[20px] border border-[var(--k-line)] bg-[var(--k-paper)] shadow-[0_22px_40px_-32px_rgba(140,90,43,.6)]">
      <div className="flex items-center gap-[10px] border-b border-[var(--k-line-2)] bg-[var(--k-cream-4)] px-4 py-[14px]">
        <span className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-[10px] border border-[var(--k-line-2)] bg-[var(--k-chip-bg)]"><Glyph kind="sheet" size={22} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="break-all font-[family-name:var(--k-mono)] text-[12.5px] font-medium">{run.filename || 'Spreadsheet upload'}</span>
          <span className="text-[11.5px] text-[var(--k-mute)]">Last upload · {stamp(run.ts)}{run.user ? ` · ${run.user}` : ''}</span>
        </span>
      </div>
      <div className="flex flex-col gap-3 px-4 py-[14px]">
        <div className="grid grid-cols-3 gap-2">
          {tiles.map(t => (
            <span key={t.l} className={`flex flex-col gap-0.5 rounded-[12px] p-[10px] ${t.on ? 'bg-[color-mix(in_srgb,var(--k-green)_14%,var(--k-paper))]' : 'bg-[var(--k-track)]'}`}>
              <span className="text-[22px] font-semibold tabular-nums" style={t.on ? { color: 'var(--k-green)' } : undefined}>{t.n}</span>
              <span className="text-[11px] font-semibold text-[var(--k-mute)]">{t.l}</span>
            </span>
          ))}
        </div>
        {run.products.length > 0 && (
          <div className="flex flex-col gap-[4px]">
            <span className="flex justify-between text-[11px] font-semibold tracking-[.1em] text-[var(--k-brown)]">
              {run.rows} ROWS<span className="tracking-normal text-[var(--k-green)]">{clean}% clean</span>
            </span>
            <span className="flex h-[10px] gap-[2px]" aria-hidden="true">
              {run.products.slice(0, 60).map((p, i) => <span key={i} className="flex-1 rounded-[2px]" style={{ background: ROW_TONE[p.status] ?? ROW_TONE.skipped }} />)}
            </span>
          </div>
        )}
        {shown.length > 0 && (
          <div className="flex flex-col gap-2">
            {shown.map(p => {
              const live = products[p.id]
              return (
                <span key={`${p.row}-${p.title}`} className="flex items-center gap-[10px] text-[12.5px]">
                  <span className="h-10 w-8 flex-none overflow-hidden rounded-[6px] bg-[var(--k-chip-bg)]">
                    {live?.image && <img src={live.image} alt="" className="h-full w-full object-contain" loading="lazy" />}
                  </span>
                  <span className="min-w-0 flex-1 font-semibold leading-snug">{live?.title ?? p.title}</span>
                  {p.family && <IdChip>{p.family}</IdChip>}
                </span>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { state } = useWizard()
  const step = currentStep(state)
  const sectionRef = useRef<HTMLElement>(null)
  const previousStep = useRef(step)
  const [past, setPast] = useState<Past | null>(null)

  useEffect(() => {
    if (previousStep.current !== step) {
      sectionRef.current?.focus()
      previousStep.current = step
    }
  }, [step])

  const runs = past?.history.length ?? 0

  return (
    <>
      <PageHero
        glyph="sheet"
        kicker="Create · Upload"
        title="Upload a catalog sheet"
        text="Drop the filled template; every row is checked against the live store, duplicates are caught, and products are created as drafts only after you confirm."
        actions={<>
          {!state.filename && <label htmlFor="upload-file" className="k-btn k-btn--y">Browse .xlsx</label>}
          <a href="/products_template.xlsx" download className="k-btn">Download template</a>
        </>}
        art={past && runs ? <LastUpload {...past} /> : undefined}
      />

      <Stepper />

      <StickyTabs items={[
        ...TAB_LABELS.slice(0, step).map((label, i) => ({ id: `step-${i + 1}`, label })),
        ...(runs ? [{ id: 'history', label: 'History', count: runs }] : []),
      ]} />

      <section
        ref={sectionRef}
        tabIndex={-1}
        aria-label={`Step ${step} of 4: ${STEP_LABELS[step - 1]}`}
        className="space-y-6 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        {step >= 1 && <div id="step-1" className="scroll-mt-16"><StepUpload /></div>}
        {step >= 2 && <div id="step-2" className="scroll-mt-16"><StepValidate /></div>}
        {step >= 3 && <div id="step-3" className="scroll-mt-16"><StepUploadShopify /></div>}
        {step >= 4 && <div id="step-4" className="scroll-mt-16"><StepResults /></div>}
        <UploadHistory onLoaded={setPast} />
      </section>
    </>
  )
}
