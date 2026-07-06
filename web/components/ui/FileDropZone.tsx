import { useCallback } from 'react';
import { motion } from 'framer-motion';
import { spring } from '@/lib/motion';
import { IconUpload, IconLoader } from '@/components/ui/icons';

interface FileDropZoneProps {
  onDrop: (file: File) => void;
  onClick: () => void;
  dragging: boolean;
  loading: boolean;
  accept?: string;
  children?: React.ReactNode;
}

export default function FileDropZone({
  onDrop,
  onClick,
  dragging,
  loading,
  accept = '.xlsx',
  children
}: FileDropZoneProps) {
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) onDrop(file);
  }, [onDrop]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDragLeave = useCallback(() => {
    // We don't need to do anything specific on drag leave for now
  }, []);

  return (
    <motion.label
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={onClick}
      animate={{ scale: dragging ? 1.01 : 1 }}
      transition={spring}
      className="panel panel-hud spotlight flex flex-col items-center justify-center text-center cursor-pointer px-4 sm:px-6 py-8 sm:py-12"
    >
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onDrop(file);
          e.target.value = '';
        }}
      />

      {/* Dashed inner frame — idle vs drag layers crossfade (opacity only) */}
      <span
        aria-hidden
        className="absolute rounded-[10px] border-2 border-dashed pointer-events-none"
        style={{
          inset: 10,
          borderColor: 'var(--border-mid)',
          opacity: dragging ? 0 : 1,
          transition: 'opacity var(--dur-fast) var(--ease-out)',
        }}
      />
      <span
        aria-hidden
        className="absolute rounded-[10px] border-2 border-dashed pointer-events-none"
        style={{
          inset: 10,
          borderColor: 'var(--accent)',
          opacity: dragging ? 1 : 0,
          transition: 'opacity var(--dur-fast) var(--ease-out)',
        }}
      />
      {/* Accent glow wash on drag-over */}
      <span
        aria-hidden
        className="absolute inset-0 rounded-[inherit] pointer-events-none"
        style={{
          background: 'var(--accent-soft)',
          opacity: dragging ? 1 : 0,
          transition: 'opacity var(--dur-med) var(--ease-out)',
        }}
      />

      <motion.div
        animate={{ scale: dragging ? 1.12 : 1, y: dragging ? -2 : 0 }}
        transition={spring}
        className="relative w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center mb-2 sm:mb-4"
        style={{
          background: 'var(--accent-soft)',
          color: 'var(--accent-text)',
          border: '1px solid var(--border-soft)',
        }}
      >
        {loading
          ? <span className="spin inline-flex"><IconLoader size={20} /></span>
          : <IconUpload size={20} />}
      </motion.div>
      <p className="relative text-sm sm:text-base font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
        {loading ? 'Reading file…' : dragging ? 'Release to upload' : 'Drop Excel here'}
      </p>
      <p className="relative microlabel mb-3 sm:mb-5">
        {loading ? 'Parsing…' : accept}
      </p>
      {!loading && (
        <span className="relative btn-primary inline-flex items-center px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm">
          Browse file
        </span>
      )}
      {children}
    </motion.label>
  );
}
