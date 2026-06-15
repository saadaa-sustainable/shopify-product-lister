import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {/* Stepper placeholder */}
      <Skeleton height="52px" borderRadius="8px" />
      {/* Upload zone */}
      <Skeleton height="160px" borderRadius="16px" />
      {/* Form fields */}
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} height="48px" borderRadius="10px" />
      ))}
      {/* Action button */}
      <Skeleton height="44px" borderRadius="10px" width="180px" />
    </div>
  );
}
