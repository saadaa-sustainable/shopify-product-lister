'use client'

import { useState, useRef, useEffect } from 'react'
import { Spinner } from '@/components/ui'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { cdnImg } from '@/lib/cdn'

interface Props {
  multi: boolean
  // value: single GID string, or array of GID strings for multi
  value: string | string[]
  // previews: map of GID -> url (best-effort; may be empty for freshly stored)
  previews: Record<string, string>
  // filenameBase: name uploaded files get (e.g. "Women Cotton Pant desktop").
  // Multi-image fields append a 1-based index.
  filenameBase?: string
  onChange: (value: string | string[], newPreviews: Record<string, string>) => void
}

interface UndoEntry {
  id: string
  gid: string
  idx: number
  timer: ReturnType<typeof setTimeout>
}

export default function ImageMetafield({ multi, value, previews, filenameBase, onChange }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [undos, setUndos] = useState<UndoEntry[]>([])
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const [dropping, setDropping] = useState(false)
  const dragIndex = useRef<number | null>(null)

  const gids: string[] = multi ? (Array.isArray(value) ? value : []) : value ? [value as string] : []

  const gidsRef = useRef(gids)
  gidsRef.current = gids
  const undosRef = useRef(undos)
  undosRef.current = undos

  useEffect(() => () => { undosRef.current.forEach(u => clearTimeout(u.timer)) }, [])

  // Esc closes lightbox
  useEffect(() => {
    if (!lightbox) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [lightbox])

  async function uploadOne(file: File, filename: string): Promise<{ gid: string; url: string }> {
    const { blob } = await convertToWebP(file)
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

  // Name uploads after the collection + field purpose (e.g. "Women Cotton Pant desktop").
  function buildFilename(file: File, index: number): string {
    const base = filenameBase
      ? (multi ? `${filenameBase} ${index + 1}` : filenameBase)
      : file.name.replace(/\.[^.]+$/, '')
    const safe = base.replace(/[^\w\s-]/g, '').replace(/\s+/g, ' ').trim() || 'image'
    return `${safe}.webp`
  }

  async function processFiles(all: File[]) {
    const files = all.filter(f => f.type.startsWith('image/'))
    if (!files.length) return
    setUploading(true)
    setError(null)
    try {
      const list = multi ? files : files.slice(0, 1)
      const startIndex = multi ? gids.length : 0
      const uploaded: { gid: string; url: string }[] = []
      for (let i = 0; i < list.length; i++) uploaded.push(await uploadOne(list[i], buildFilename(list[i], startIndex + i)))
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

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length) processFiles(files)
  }

  // OS drag-and-drop (drop image files from the computer).
  function onDropFiles(e: React.DragEvent) {
    e.preventDefault()
    setDropping(false)
    if (dragIndex.current != null) return // internal reorder, not an external file drop
    const files = Array.from(e.dataTransfer.files ?? [])
    if (files.length) processFiles(files)
  }

  // Remove with a 10s undo window (mirrors the Images tab).
  function removeAt(gid: string) {
    const idx = gids.indexOf(gid)
    if (multi) onChange(gids.filter(g => g !== gid), previews)
    else onChange('', previews)
    const id = `${gid}:${undos.length}:${gids.length}`
    const timer = setTimeout(() => setUndos(u => u.filter(x => x.id !== id)), 10000)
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

  // Drag-to-reorder (multi only).
  function dropAt(to: number) {
    const from = dragIndex.current
    dragIndex.current = null
    setDragging(null)
    setDragOver(null)
    if (from == null || from === to) return
    const arr = [...gids]
    const [m] = arr.splice(from, 1)
    arr.splice(to, 0, m)
    onChange(arr, previews)
  }

  const reorderable = multi && gids.length > 1

  return (
    <div className="space-y-2.5">
      <div
        className="flex flex-wrap gap-2.5"
        onDragOver={e => { if (dragIndex.current == null) { e.preventDefault(); setDropping(true) } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false) }}
        onDrop={onDropFiles}
      >
        {gids.map((gid, i) => (
          <div
            key={gid}
            className="relative group"
            draggable={reorderable}
            onDragStart={() => { if (reorderable) { dragIndex.current = i; setDragging(i) } }}
            onDragEnd={() => { setDragging(null); setDragOver(null); dragIndex.current = null }}
            onDragOver={e => { if (reorderable) { e.preventDefault(); setDragOver(i) } }}
            onDrop={e => { if (reorderable) { e.preventDefault(); dropAt(i) } }}
            style={{ opacity: dragging === i ? 0.4 : 1, transition: 'opacity 0.15s' }}
          >
            {previews[gid] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cdnImg(previews[gid], 96)}
                width={96}
                height={128}
                alt=""
                loading="lazy"
                decoding="async"
                onClick={() => setLightbox(previews[gid])}
                className={`w-24 h-32 rounded-xl object-contain border cursor-zoom-in transition-transform ${reorderable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                style={{ borderColor: dragOver === i ? 'var(--accent)' : 'var(--border)', background: 'var(--bg-muted)', outline: dragOver === i ? '2px solid var(--accent)' : 'none' }}
              />
            ) : (
              <div className="w-24 h-32 rounded-xl flex flex-col items-center justify-center gap-1 border" style={{ background: 'var(--bg-muted)', borderColor: 'var(--border)', color: 'var(--text3)' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" /></svg>
                <span className="text-[9px]">saved</span>
              </div>
            )}

            {/* Position badge (multi) */}
            {multi && (
              <span className="absolute top-1.5 left-1.5 text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full pointer-events-none" style={{ background: 'rgba(0,0,0,0.55)', color: '#fff' }}>{i + 1}</span>
            )}

            <button type="button" onClick={() => removeAt(gid)} aria-label="Remove image" className="absolute -top-2 -right-2 w-6 h-6 rounded-full flex items-center justify-center text-white transition-transform hover:scale-110 active:scale-95 shadow" style={{ background: 'var(--error-mid)' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
        ))}

        <label
          onDragOver={e => { e.preventDefault(); if (dragIndex.current == null) setDropping(true) }}
          onDragLeave={() => setDropping(false)}
          onDrop={onDropFiles}
          className="w-24 h-32 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors hover:border-solid"
          style={{ borderColor: dropping ? 'var(--accent)' : 'var(--border-mid)', background: dropping ? 'var(--accent-soft)' : 'transparent', color: dropping ? 'var(--text)' : 'var(--text3)' }}
        >
          {uploading ? (
            <Spinner size={22} label="Uploading image" />
          ) : (
            <>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
              <span className="text-[10px] font-medium text-center leading-tight px-1">{dropping ? 'Drop here' : multi ? 'Add / drop' : gids.length ? 'Replace' : 'Add / drop'}</span>
            </>
          )}
          <input type="file" accept="image/*" multiple={multi} className="hidden" onChange={onPick} disabled={uploading} />
        </label>
      </div>

      {reorderable && <p className="text-[11px]" style={{ color: 'var(--text3)' }}>Drag images to reorder · click to enlarge</p>}
      {error && <p className="text-xs" style={{ color: 'var(--error-text)' }}>{error}</p>}

      {/* Undo toasts */}
      {undos.map(u => (
        <div key={u.id} className="relative overflow-hidden flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)' }}>
          <span style={{ color: 'var(--text2)' }}>Image removed</span>
          <button type="button" onClick={() => undo(u.id)} className="ml-auto font-bold transition-opacity hover:opacity-70" style={{ color: 'var(--text-link)' }}>Undo</button>
          <span className="cmf-countdown-bar absolute bottom-0 left-0 h-0.5" style={{ background: 'var(--accent)' }} />
        </div>
      ))}

      {/* Lightbox */}
      {lightbox && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.88)' }} onClick={() => setLightbox(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="" className="rounded-xl object-contain" style={{ maxWidth: '92vw', maxHeight: '88vh' }} onClick={e => e.stopPropagation()} />
          <button onClick={() => setLightbox(null)} aria-label="Close" className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full text-white text-xl" style={{ background: 'rgba(255,255,255,0.18)' }}>×</button>
          <p className="absolute bottom-5 text-xs" style={{ color: 'rgba(255,255,255,0.45)' }}>Press Esc to close</p>
        </div>
      )}
    </div>
  )
}
