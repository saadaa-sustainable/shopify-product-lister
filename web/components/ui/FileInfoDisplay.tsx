import { motion } from 'framer-motion';
import { listItem, spring } from '@/lib/motion';
import { IconFile } from '@/components/ui/icons';

interface FileInfoProps {
  filename: string;
  rowCount: number;
}

export default function FileInfo({ filename, rowCount }: FileInfoProps) {
  return (
    <motion.div
      variants={listItem}
      initial="hidden"
      animate="visible"
      exit="hidden"
      className="panel flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-3 sm:py-4"
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{
            background: 'var(--accent-soft)',
            color: 'var(--accent-text)',
            border: '1px solid var(--border-soft)',
          }}
        >
          <IconFile size={18} />
        </div>
        <div className="min-w-0">
          <p className="microlabel mb-0.5">File loaded</p>
          <p className="text-xs sm:text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{filename}</p>
          <p className="mono-num text-[10px] sm:text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {rowCount} product{rowCount !== 1 ? 's' : ''} ready
          </p>
        </div>
      </div>
      <motion.button
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.97 }}
        transition={spring}
        className="btn-secondary flex-shrink-0 text-[10px] sm:text-xs px-2.5 sm:px-3 py-1 sm:py-1.5"
      >
        Change
      </motion.button>
    </motion.div>
  );
}
