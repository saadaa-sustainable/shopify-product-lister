import Skeleton from '@/components/ui/Skeleton';

/** Kit-shaped placeholder: hero card, stat strip, then content rows. */
export default function Loading() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <Skeleton height="180px" borderRadius="22px" />
      <Skeleton height="72px" borderRadius="20px" />
      <Skeleton height="46px" borderRadius="14px" />
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} height="72px" borderRadius="14px" />
      ))}
    </div>
  );
}
