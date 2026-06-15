import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {/* Search bar */}
      <Skeleton height="44px" borderRadius="10px" />
      {/* Swatch grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 'var(--space-3)' }}>
        {Array.from({ length: 18 }).map((_, i) => (
          <Skeleton key={i} height="96px" borderRadius="12px" />
        ))}
      </div>
    </div>
  );
}
