'use client'

import { useWizard, currentStep } from '@/context/wizard'
import StepUpload from '@/components/steps/StepUpload'
import StepValidate from '@/components/steps/StepValidate'
import StepUploadShopify from '@/components/steps/StepUploadShopify'
import StepResults from '@/components/steps/StepResults'

export default function DashboardPage() {
  const { state } = useWizard()
  const step = currentStep(state)

  return (
    <div className="space-y-6 sm:space-y-8">
      <StepUpload />
      {step >= 2 && <StepValidate />}
      {step >= 3 && <StepUploadShopify />}
      {step >= 4 && <StepResults />}
    </div>
  )
}
