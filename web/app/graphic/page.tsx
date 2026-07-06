import GraphicUploader from '@/components/graphic/GraphicUploader'
import { AnimatedSection } from '@/components/AnimatedLayout'

export default function GraphicPage() {
  return (
    <>
      <AnimatedSection>
        <p className="microlabel mb-1">Image Ops</p>
        <h1 className="text-xl sm:text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
          Product Images
        </h1>
      </AnimatedSection>
      <GraphicUploader />
    </>
  )
}
