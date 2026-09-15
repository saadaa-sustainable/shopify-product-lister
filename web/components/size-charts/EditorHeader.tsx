'use client'

import { ArrowLeft, Save, Upload, History as HistoryIcon, MoreHorizontal, Trash2, Copy, Columns2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/DropdownMenu'
import { type Draft, type Busy, TOOLBTN } from './model'

interface Props {
  draft: Draft
  busy: Busy
  /** True when what is on screen differs from what was opened or last saved. */
  dirty: boolean
  /** True when a saved draft exists on top of the published chart. */
  hasDraft: boolean
  blocked?: string
  deleted?: boolean
  productCount: number
  onBack: () => void
  onName: (v: string) => void
  onSave: () => void
  onPublish: () => void
  onHistory: () => void
  onCompare: () => void
  onDuplicate: () => void
  onDelete: () => void
}

/** Sticky bar: where you are, what this chart is called, its state, and the two writes.
 *  The name is edited in place — a chart's title is the first thing anyone changes, and a
 *  separate field for it pushed the actual chart below the fold. */
export function EditorHeader({ draft, busy, dirty, hasDraft, blocked, deleted, productCount, onBack, onName, onSave, onPublish, onHistory, onCompare, onDuplicate, onDelete }: Props) {
  /* Save only when something changed; Publish when something changed OR a saved draft is
     waiting. A published chart with nothing pending has nothing to write, so both go quiet. */
  const canSave = draft.isNew || dirty
  const canPublish = (draft.isNew || dirty || hasDraft) && !blocked
  const status = deleted
    ? { label: 'Deleted — publish to restore', cls: 'bg-[var(--error-bg)] text-[var(--error-text)]' }
    : draft.isNew
    ? { label: 'New · not saved', cls: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]' }
    : dirty
      ? { label: 'Unsaved changes', cls: 'bg-[var(--warning-bg)] text-[var(--warning-text)]' }
      : hasDraft
        ? { label: 'Draft saved · not published', cls: 'bg-[var(--warning-bg)] text-[var(--warning-text)]' }
        : { label: 'Published', cls: 'bg-[var(--success-bg)] text-[var(--success-text)]' }

  return (
    <div className="top-0 z-20 -mx-3 mb-4 border-b border-[var(--border-primary)] bg-[var(--bg-white)]/95 px-3 py-2.5 backdrop-blur sm:sticky sm:-mx-4 sm:mb-6 sm:px-4 sm:py-3 lg:-mx-6 lg:px-6">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-2 sm:gap-3">
        <button type="button" onClick={onBack}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-page-alt)] hover:text-[var(--text-primary)]">
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Size charts</span>
        </button>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <input
            aria-label="Chart name"
            value={draft.name}
            onChange={e => onName(e.target.value)}
            placeholder="Untitled size chart"
            className="min-w-0 flex-1 truncate rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[16px] font-semibold text-[var(--text-primary)] placeholder:font-medium placeholder:text-[var(--text-tertiary)] hover:border-[var(--border-soft)] focus:border-[var(--brand-primary)] focus:bg-[var(--bg-white)] focus:outline-none sm:text-[18px]"
          />
          <span className={`hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold md:inline-flex ${status.cls}`}>{status.label}</span>
          {!draft.isNew && productCount > 0 && (
            <span className="hidden shrink-0 text-[12px] text-[var(--text-tertiary)] lg:inline">{productCount} product{productCount === 1 ? '' : 's'}</span>
          )}
        </div>

        <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
          <Button size="sm" variant="secondary" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={onSave} disabled={!!busy || !canSave}
            title={canSave ? undefined : 'Nothing to save — no changes since it was opened'}>
            {busy === 'save' ? <Spinner /> : <Save className="h-4 w-4" />} <span>Save<span className="hidden sm:inline"> draft</span></span>
          </Button>
          <Button size="sm" className={TOOLBTN + ' flex-1 sm:flex-none'} onClick={onPublish} disabled={!!busy || !canPublish}
            title={blocked ?? (canPublish ? undefined : 'Already published — edit something to publish again')}>
            {busy === 'publish' ? <Spinner /> : <Upload className="h-4 w-4" />} <span>Publish</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="More actions" disabled={!!busy}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-page-alt)] hover:text-[var(--text-primary)] disabled:opacity-40 sm:h-10 sm:w-10">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {!draft.isNew && <DropdownMenuItem onSelect={onHistory}><HistoryIcon className="h-4 w-4" /> History</DropdownMenuItem>}
              {!draft.isNew && <DropdownMenuItem onSelect={onCompare}><Columns2 className="h-4 w-4" /> Compare with another chart</DropdownMenuItem>}
              {!draft.isNew && <DropdownMenuItem onSelect={onDuplicate}><Copy className="h-4 w-4" /> Duplicate</DropdownMenuItem>}
              {!draft.isNew && <DropdownMenuSeparator />}
              <DropdownMenuItem onSelect={onDelete} disabled={draft.isNew}
                className="text-[var(--error-text)] data-[highlighted]:bg-[var(--error-bg)] data-[highlighted]:text-[var(--error-text)]">
                <Trash2 className="h-4 w-4" /> Delete chart
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <div className="px-3 py-1.5 text-[11px] text-[var(--text-tertiary)]">Reference <code className="select-all">{draft.id}</code></div>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  )
}
