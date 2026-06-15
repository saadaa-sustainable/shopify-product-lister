import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {/* Search/filter bar */}
      <Skeleton height="44px" borderRadius="10px" />
      {/* Collection rows */}
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} height="72px" borderRadius="12px" />
      ))}
    </div>
  );
}
