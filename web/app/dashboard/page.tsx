'use client'

import dynamic from 'next/dynamic'
import { useWizard, currentStep } from '@/context/wizard'
import StepUpload from '@/components/steps/StepUpload'

// Steps 2–4 are gated behind progress; only Step 1 paints first. Defer their
// trees off the initial dashboard chunk.
const StepValidate = dynamic(() => import('@/components/steps/StepValidate'))
const StepUploadShopify = dynamic(() => import('@/components/steps/StepUploadShopify'))
const StepResults = dynamic(() => import('@/components/steps/StepResults'))

export default function DashboardPage() {
  const { state } = useWizard()
  const step = currentStep(state)

  return (
    <div className="space-y-4 sm:space-y-6">
      <StepUpload />
      {step >= 2 && <StepValidate />}
      {step >= 3 && <StepUploadShopify />}
      {step >= 4 && <StepResults />}
    </div>
  )
}
