'use client';

import { motion } from 'framer-motion';
import { FileSpreadsheet } from 'lucide-react';

interface FileInfoProps {
  filename: string;
  rowCount: number;
}

export default function FileInfo({ filename, rowCount }: FileInfoProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-3 rounded-lg sm:rounded-xl px-3 sm:px-4 py-3 sm:py-4 border border-[var(--glass-border)] bg-[var(--glass-bg)] backdrop-blur-lg shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center flex-shrink-0 brand-gradient border border-[var(--glass-border)] shadow-[var(--shadow-press)]">
          <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5 text-[var(--primary-foreground)]" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-semibold truncate text-[var(--text-primary)]">{filename}</p>
          <p className="text-[10px] sm:text-xs mt-0.5 text-[var(--text-secondary)]">
            <span className="font-mono tabular-nums">{rowCount}</span> product{rowCount !== 1 ? 's' : ''} ready
          </p>
        </div>
      </div>
      <motion.button
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className="btn-secondary flex-shrink-0 text-[10px] sm:text-xs px-2.5 sm:px-3 py-1 sm:py-1.5"
      >
        Change
      </motion.button>
    </motion.div>
  );
}
