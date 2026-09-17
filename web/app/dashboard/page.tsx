'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef } from 'react'
import { useWizard, currentStep } from '@/context/wizard'
import StepUpload from '@/components/steps/StepUpload'

// Steps 2–4 are gated behind progress; only Step 1 paints first. Defer their
// trees off the initial dashboard chunk.
const StepValidate = dynamic(() => import('@/components/steps/StepValidate'))
const StepUploadShopify = dynamic(() => import('@/components/steps/StepUploadShopify'))
const StepResults = dynamic(() => import('@/components/steps/StepResults'))
// Past uploads, below the wizard — useful at every step, so it is not gated on progress.
const UploadHistory = dynamic(() => import('@/components/steps/UploadHistory').then(m => m.UploadHistory))

export default function DashboardPage() {
  const { state } = useWizard()
  const step = currentStep(state)
  const sectionRef = useRef<HTMLElement>(null)
  const previousStep = useRef(step)
  const stepLabel = ['Upload spreadsheet', 'Validate products', 'Publish to Shopify', 'Upload results'][step - 1]

  useEffect(() => {
    if (previousStep.current !== step) {
      sectionRef.current?.focus()
      previousStep.current = step
    }
  }, [step])

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={`Step ${step} of 4: ${stepLabel}`}
      className="space-y-5 rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      {step >= 1 && <StepUpload />}
      {step >= 2 && <StepValidate />}
      {step >= 3 && <StepUploadShopify />}
      {step >= 4 && <StepResults />}
      <UploadHistory />
    </section>
  )
}
