import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {/* Search input */}
      <Skeleton height="52px" borderRadius="12px" />
      {/* Result cards */}
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} height="80px" borderRadius="12px" />
      ))}
    </div>
  );
}
