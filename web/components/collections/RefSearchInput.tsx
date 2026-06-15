'use client'

import { Button, Input } from '@/components/ui'

interface Props {
  value: string
  onChange: (q: string) => void
  onSearch: () => void
  onClose: () => void
}

// Presentational search box for RefPicker. Holds no state — q + handlers live in
// the RefPicker orchestrator and are passed down.
export default function RefSearchInput({ value, onChange, onSearch, onClose }: Props) {
  return (
    <div className="flex gap-2">
      <Input
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onSearch() } }}
        placeholder="Search…"
        aria-label="Search references"
        className="min-h-[36px] px-2.5 py-1.5 text-sm"
      />
      <Button type="button" size="sm" onClick={onSearch} className="shrink-0">Go</Button>
      <Button type="button" size="sm" variant="secondary" onClick={onClose} className="shrink-0">Close</Button>
    </div>
  )
}
