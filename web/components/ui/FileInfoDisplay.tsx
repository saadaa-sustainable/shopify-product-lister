'use client';

import { Glyph } from '@/components/kit';

interface FileInfoProps {
  filename: string;
  rowCount: number;
  /** Clears the loaded file so another spreadsheet can be picked. */
  onChangeFile?: () => void;
}

/** The loaded sheet: glyph chip, file name (mono, never truncated), row count, Change. */
export default function FileInfo({ filename, rowCount, onChangeFile }: FileInfoProps) {
  return (
    <div className="k-panel k-rise flex flex-wrap items-center gap-3">
      <span className="k-chip"><Glyph kind="sheet" size={22} /></span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-all font-[family-name:var(--k-mono)] text-[13.5px] font-medium">{filename}</span>
        <span className="text-[12.5px] text-[var(--k-mute)]">
          <span className="tabular-nums">{rowCount}</span> product{rowCount !== 1 ? 's' : ''} ready
        </span>
      </span>
      <button type="button" onClick={onChangeFile} className="k-btn">Change</button>
    </div>
  );
}
