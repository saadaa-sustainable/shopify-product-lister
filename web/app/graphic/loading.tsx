import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {/* Drop zone */}
      <Skeleton height="140px" borderRadius="16px" />
      {/* Image grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 'var(--space-3)' }}>
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} height="140px" borderRadius="12px" />
        ))}
      </div>
    </div>
  );
}
