'use client'

import { useState, useRef, useEffect } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'

interface Props {
  multi: boolean
  // value: single GID string, or array of GID strings for multi
  value: string | string[]
  // previews: map of GID -> url (best-effort; may be empty for freshly stored)
  previews: Record<string, string>
  onChange: (value: string | string[], newPreviews: Record<string, string>) => void
}

interface UndoEntry {
  id: string
  gid: string
  idx: number
  timer: ReturnType<typeof setTimeout>
}

export default function ImageMetafield({ multi, value, previews, onChange }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [undos, setUndos] = useState<UndoEntry[]>([])

  const gids: string[] = multi ? (Array.isArray(value) ? value : []) : value ? [value as string] : []

  // Keep latest gids for undo re-insertion (props change between remove and undo).
  const gidsRef = useRef(gids)
  gidsRef.current = gids
  const undosRef = useRef(undos)
  undosRef.current = undos

  useEffect(() => () => { undosRef.current.forEach(u => clearTimeout(u.timer)) }, [])

  async function uploadOne(file: File): Promise<{ gid: string; url: string }> {
    const { blob, filename } = await convertToWebP(file)
    const data = await fileToBase64(blob)
    const res = await fetch('/api/shopify/collections/upload-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, mimeType: 'image/webp', data }),
    })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error || 'Upload failed')
    return { gid: json.gid, url: json.url }
  }

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!files.length) return
    setUploading(true)
    setError(null)
    try {
      const uploaded: { gid: string; url: string }[] = []
      for (const f of multi ? files : files.slice(0, 1)) {
        uploaded.push(await uploadOne(f))
      }
      const newPreviews = { ...previews }
      uploaded.forEach(u => { if (u.url) newPreviews[u.gid] = u.url })
      if (multi) onChange([...gids, ...uploaded.map(u => u.gid)], newPreviews)
      else onChange(uploaded[0].gid, newPreviews)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  // Remove optimistically with a 10s undo window (mirrors the Images tab).
  function removeAt(gid: string) {
    const idx = gids.indexOf(gid)
    if (multi) onChange(gids.filter(g => g !== gid), previews)
    else onChange('', previews)

    const id = `${gid}:${undos.length}:${gids.length}`
    const timer = setTimeout(() => {
      setUndos(u => u.filter(x => x.id !== id))
    }, 10000)
    setUndos(u => [...u, { id, gid, idx, timer }])
  }

  function undo(id: string) {
    const entry = undosRef.current.find(u => u.id === id)
    if (!entry) return
    clearTimeout(entry.timer)
    if (multi) {
      const cur = [...gidsRef.current]
      cur.splice(Math.min(entry.idx, cur.length), 0, entry.gid)
      onChange(cur, previews)
    } else {
      onChange(entry.gid, previews)
    }
    setUndos(u => u.filter(x => x.id !== id))
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {gids.map(gid => (
          <div key={gid} className="relative group">
            {previews[gid] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previews[gid]} alt="" className="w-16 h-16 rounded-lg object-contain border" style={{ borderColor: 'var(--border)', background: 'var(--bg-muted)' }} />
            ) : (
              <div className="w-16 h-16 rounded-lg flex flex-col items-center justify-center gap-0.5 border" style={{ background: 'var(--bg-muted)', borderColor: 'var(--border)', color: 'var(--text3)' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" /></svg>
                <span className="text-[8px]">saved</span>
              </div>
            )}
            <button type="button" onClick={() => removeAt(gid)} aria-label="Remove image" className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-white transition-transform hover:scale-110 active:scale-95" style={{ background: 'var(--error-mid)' }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
        ))}
        <label className="w-16 h-16 rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer transition-colors hover:border-solid" style={{ borderColor: 'var(--border-mid)', color: 'var(--text3)' }}>
          {uploading ? (
            <svg className="animate-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 12a9 9 0 1 1-6.2-8.5" /></svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
          )}
          <input type="file" accept="image/*" multiple={multi} className="hidden" onChange={handleFiles} disabled={uploading} />
        </label>
      </div>

      {error && <p className="text-xs" style={{ color: 'var(--error-text)' }}>{error}</p>}

      {/* Undo toasts — 10s window before removal stands */}
      {undos.map(u => (
        <div key={u.id} className="relative overflow-hidden flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)' }}>
          <span style={{ color: 'var(--text2)' }}>Image removed</span>
          <button type="button" onClick={() => undo(u.id)} className="ml-auto font-bold transition-opacity hover:opacity-70" style={{ color: 'var(--text-link)' }}>Undo</button>
          <span className="cmf-countdown-bar absolute bottom-0 left-0 h-0.5" style={{ background: 'var(--accent)' }} />
        </div>
      ))}
    </div>
  )
}
