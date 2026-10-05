'use client';

import { useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { Glyph } from '@/components/kit';
import { cn } from '@/lib/utils';

interface FileDropZoneProps {
  onDrop: (file: File) => void;
  dragging: boolean;
  loading: boolean;
  accept?: string;
  /** id of the file input, so a button elsewhere (the page hero) can be a <label htmlFor>. */
  inputId?: string;
  children?: React.ReactNode;
}

/** Kit drop zone: dashed cream panel, sheet glyph, one yellow "Browse file" button. */
export default function FileDropZone({
  onDrop,
  dragging,
  loading,
  accept = '.xlsx',
  inputId,
  children
}: FileDropZoneProps) {
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) onDrop(file);
  }, [onDrop]);

  return (
    <label
      onDragOver={e => e.preventDefault()}
      onDrop={handleDrop}
      aria-busy={loading}
      className={cn(
        'k-panel k-hl relative flex flex-1 cursor-pointer flex-col items-center justify-center gap-3 px-5 py-8 text-center',
        'border-[1.5px] border-dashed transition-[border-color,background-color] duration-150',
        'bg-[radial-gradient(120%_140%_at_50%_0%,var(--k-cream-3),var(--k-cream-4)_70%)]',
        'focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2',
        dragging ? 'border-[var(--k-y-line)]' : 'border-[var(--k-line-hover)] hover:border-[var(--k-y-line)]',
      )}
    >
      <input
        id={inputId}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onDrop(file);
          e.target.value = '';
        }}
      />
      {loading
        ? <Loader2 className="h-12 w-12 animate-spin text-[var(--k-brown)]" aria-hidden="true" />
        : <Glyph kind="sheet" size={56} live={dragging} />}
      <h2 className="k-pt !text-[19px]">
        {loading ? 'Reading file…' : dragging ? 'Release to upload' : 'Drop the filled template here'}
      </h2>
      <p className="m-0 text-[13.5px] text-[var(--k-mute)]">
        {loading ? 'Parsing…' : `One ${accept} file · one row per product · required: title, handle, base_price, sku`}
      </p>
      {!loading && <span className="k-btn k-btn--y">Browse file</span>}
      {children}
    </label>
  );
}
