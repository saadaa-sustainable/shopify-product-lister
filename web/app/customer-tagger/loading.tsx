import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {/* Search */}
      <Skeleton height="44px" borderRadius="10px" />
      {/* Filter controls */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
        <Skeleton height="44px" borderRadius="10px" />
        <Skeleton height="44px" borderRadius="10px" />
      </div>
      {/* Customer rows */}
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} height="64px" borderRadius="10px" />
      ))}
    </div>
  );
}
