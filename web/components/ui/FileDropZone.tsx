'use client';

import { useCallback } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Sparkles, FolderOpen } from 'lucide-react';
import { springSoft, springPop } from '@/lib/motion';
import { cn } from '@/lib/utils';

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
      animate={{ scale: dragging ? 1.02 : 1 }}
      transition={springSoft}
      className={cn(
        'relative flex flex-col items-center justify-center text-center cursor-pointer',
        'rounded-xl sm:rounded-2xl border-2 border-dashed px-4 sm:px-6 py-8 sm:py-12',
        'bg-[var(--glass-bg)] backdrop-blur-lg shadow-[var(--shadow-xs)] transition-[transform,opacity] duration-200',
        'focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-base)]',
        dragging
          ? 'border-[var(--reef-teal)] bg-[var(--accent-soft)] aurora-glow'
          : 'border-[var(--border-mid)] hover:border-[var(--reef-teal)]',
      )}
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
      <motion.div
        animate={{ scale: dragging ? 1.15 : 1 }}
        transition={springPop}
        className="mb-2 sm:mb-4"
        style={{ color: dragging ? 'var(--reef-teal)' : 'var(--text-secondary)' }}
      >
        {loading ? (
          <Loader2 className="w-8 h-8 sm:w-10 sm:h-10 animate-spin" aria-hidden="true" />
        ) : dragging ? (
          <Sparkles className="w-8 h-8 sm:w-10 sm:h-10" aria-hidden="true" />
        ) : (
          <FolderOpen className="w-8 h-8 sm:w-10 sm:h-10" aria-hidden="true" />
        )}
      </motion.div>
      <p className="text-sm sm:text-base font-semibold mb-1 font-display text-[var(--text-primary)]">
        {loading ? 'Reading file…' : dragging ? 'Release to upload' : 'Drop Excel here'}
      </p>
      <p className="text-[10px] sm:text-xs mb-3 sm:mb-5 font-mono text-[var(--text-tertiary)]">
        {loading ? 'Parsing…' : accept}
      </p>
      {!loading && (
        <span className="btn-primary px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm">
          Browse file
        </span>
      )}
      {children}
    </motion.label>
  );
}
