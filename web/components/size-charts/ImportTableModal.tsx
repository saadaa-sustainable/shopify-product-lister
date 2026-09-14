'use client'

import { useState } from 'react'
import { FileSpreadsheet, ClipboardPaste } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { FIELD, TOOLBTN } from './model'

/** Kiwi-style import chooser, with only the methods that actually work: a CSV/TSV file, or a
 *  pasted table. Image, PDF and web-page extraction need a service we do not run, so those
 *  cards are not shown rather than shown dead. */
export function ImportTableModal({ onClose, onImport }: { onClose: () => void; onImport: (text: string) => boolean }) {
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const CARD = 'flex flex-col items-center gap-2 rounded-xl border p-5 text-center transition-colors'
  const IDLE = 'border-[var(--border-primary)] bg-[var(--bg-white)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-tint)]'
  const ON = 'border-[var(--brand-primary)] bg-[var(--brand-tint)]'
  return (
    <Modal open onClose={onClose} title="Import a table" width={720}>
      <p className="text-[13px] text-[var(--text-secondary)]">
        One table, replacing the current grid. The first row is read as the measurement names and the first column as the sizes, so include the headings.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className={`${CARD} ${IDLE} cursor-pointer`}>
          <FileSpreadsheet className="h-8 w-8 text-[var(--text-secondary)]" />
          <span className="text-sm font-semibold text-[var(--text-primary)]">From a CSV file</span>
          <span className="text-[12px] text-[var(--text-secondary)]">Upload a CSV or TSV export of your size chart.</span>
          <input type="file" className="sr-only" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
            onChange={async e => { const f = e.target.files?.[0]; if (f) onImport(await f.text()); e.target.value = '' }} />
          <span className="mt-1 rounded-lg border border-[var(--border-primary)] px-3 py-1.5 text-[12px] font-semibold">Choose file</span>
        </label>
        <button type="button" onClick={() => setPaste(v => !v)} className={`${CARD} ${paste ? ON : IDLE}`}>
          <ClipboardPaste className="h-8 w-8 text-[var(--text-secondary)]" />
          <span className="text-sm font-semibold text-[var(--text-primary)]">Paste a table</span>
          <span className="text-[12px] text-[var(--text-secondary)]">Copy the block out of Excel, Sheets or Numbers.</span>
          <span className="mt-1 rounded-lg border border-[var(--border-primary)] px-3 py-1.5 text-[12px] font-semibold">{paste ? 'Hide the box' : 'Paste it in'}</span>
        </button>
      </div>
      {paste && (
        <div className="mt-4">
          <textarea value={text} onChange={e => setText(e.target.value)} rows={8} autoFocus
            placeholder={'SIZE\tWAIST\tHIP\nS\t29" - 31"\t35" - 36"'} className={FIELD + ' font-mono text-[12px]'} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" className={TOOLBTN} disabled={!text.trim()} onClick={() => onImport(text)}>Import</Button>
            <Button size="sm" variant="secondary" className={TOOLBTN} onClick={onClose}>Cancel</Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
