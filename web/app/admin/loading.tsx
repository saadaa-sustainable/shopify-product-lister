import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {/* Section header */}
      <Skeleton height="32px" borderRadius="6px" width="200px" />
      {/* Table header */}
      <Skeleton height="40px" borderRadius="8px" />
      {/* Table rows */}
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} height="56px" borderRadius="8px" />
      ))}
    </div>
  );
}
