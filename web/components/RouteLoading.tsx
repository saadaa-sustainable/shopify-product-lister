import Skeleton from '@/components/ui/Skeleton'

/** Shown the moment a nav link is clicked, inside the page's own shell, while the route loads. */
export default function RouteLoading() {
  return (
    <div style={{ display: 'grid', gap: 20 }} aria-busy="true" aria-label="Loading">
      <Skeleton height="132px" borderRadius="22px" />
      <Skeleton height="46px" borderRadius="14px" />
      <Skeleton height="320px" borderRadius="22px" />
    </div>
  )
}
