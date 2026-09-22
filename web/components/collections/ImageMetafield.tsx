'use client'

import { useState, useRef, useEffect } from 'react'
import { Spinner } from '@/components/ui'
import { Modal } from '@/components/ui/Modal'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { cdnImg } from '@/lib/cdn'
import { metafieldFileName } from '@/lib/collection-metafields'

interface Props {
  multi: boolean
  // value: single GID string, or array of GID strings for multi
  value: string | string[]
  // previews: map of GID -> url (best-effort; may be empty for freshly stored)
  previews: Record<string, string>
  // filenameBase: name uploaded files get (e.g. "Women Cotton Pant desktop").
  // Multi-image fields append a 1-based index.
  filenameBase?: string
  // aspect: set for banner fields — single image shown full width at its own ratio; `aspect` sizes the empty slot.
  aspect?: string
  onChange: (value: string | string[], newPreviews: Record<string, string>) => void
}

interface UndoEntry {
  id: string
  gid: string
  idx: number
  timer: ReturnType<typeof setTimeout>
}

export default function ImageMetafield({ multi, value, previews, filenameBase, aspect, onChange }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [undos, setUndos] = useState<UndoEntry[]>([])
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const [dropping, setDropping] = useState(false)
  const [reorderAnnouncement, setReorderAnnouncement] = useState('')
  // gid -> blob: url of the file just uploaded, shown until Shopify hands back its CDN url.
  const [local, setLocal] = useState<Record<string, string>>({})
  const dragIndex = useRef<number | null>(null)

  const gids: string[] = multi ? (Array.isArray(value) ? value : []) : value ? [value as string] : []

  const gidsRef = useRef(gids)
  gidsRef.current = gids
  const undosRef = useRef(undos)
  undosRef.current = undos
  const previewsRef = useRef(previews)
  previewsRef.current = previews
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const localRef = useRef(local)
  localRef.current = local
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      undosRef.current.forEach(u => clearTimeout(u.timer))
      Object.values(localRef.current).forEach(u => URL.revokeObjectURL(u))
    }
  }, [])

  const src = (gid: string): string | undefined => previews[gid] || local[gid]

  // Shopify can take longer than the upload call waits (big banners): keep asking for the CDN url,
  // every 3s for about a minute, then feed it into previews like a normal upload.
  async function waitForUrl(gid: string) {
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 3000))
      if (!mounted.current) return
      try {
        const res = await fetch(`/api/shopify/collections/upload-file?gid=${encodeURIComponent(gid)}`)
        const json = await res.json()
        if (json.url) {
          const cur = gidsRef.current
          onChangeRef.current(multi ? cur : cur[0] ?? '', { ...previewsRef.current, [gid]: json.url })
          return
        }
      } catch { /* network blip: try again */ }
    }
  }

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
    if (!json.url) {
      setLocal(l => ({ ...l, [json.gid]: URL.createObjectURL(blob) }))
      void waitForUrl(json.gid)
    }
    return { gid: json.gid, url: json.url }
  }

  // Name uploads after the collection + field purpose plus a timestamp (e.g. "Women Cotton Pant desktop
  // 20260922-1819.webp") — a fresh file per upload, so Save is what changes the live banner.
  function buildFilename(file: File, index: number): string {
    return metafieldFileName({ base: filenameBase, originalName: file.name, multi, index })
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
    setReorderAnnouncement(`Image moved to position ${to + 1} of ${arr.length}.`)
  }

  function moveImage(from: number, offset: -1 | 1) {
    const to = from + offset
    if (to < 0 || to >= gids.length) return
    const arr = [...gids]
    const [moved] = arr.splice(from, 1)
    arr.splice(to, 0, moved)
    onChange(arr, previews)
    setReorderAnnouncement(`Image moved to position ${to + 1} of ${arr.length}.`)
  }

  const reorderable = multi && gids.length > 1
  const banner = Boolean(aspect) && !multi

  return (
    <div className="space-y-2.5">
      {banner ? (
        <div
          className="relative rounded-xl border overflow-hidden flex items-center justify-center"
          style={{ aspectRatio: gids[0] && src(gids[0]) ? undefined : aspect, background: dropping ? 'var(--brand-tint)' : 'var(--bg-muted)', borderColor: dropping ? 'var(--brand-primary)' : 'var(--border)' }}
          onDragOver={e => { e.preventDefault(); setDropping(true) }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false) }}
          onDrop={onDropFiles}
        >
          {gids[0] && src(gids[0]) ? (
            <button type="button" onClick={() => setLightbox(src(gids[0]) ?? null)} aria-label="Open banner preview" className="block w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cdnImg(src(gids[0]), 900)} alt="" loading="lazy" decoding="async" className="block w-full h-auto max-h-80 object-contain" />
            </button>
          ) : (
            <span className="text-xs font-medium" style={{ color: 'var(--text3)' }}>
              {uploading ? 'Uploading…' : dropping ? 'Drop here' : gids[0] ? 'Saved image (no preview)' : 'No image. Drop one here or click Add.'}
            </span>
          )}
          <div className="absolute bottom-2 right-2 flex gap-1.5">
            <label className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg text-xs font-semibold cursor-pointer shadow focus-within:ring-2 focus-within:ring-[var(--ring)]" style={{ background: 'var(--bg-white)', color: 'var(--text)' }}>
              {uploading && <Spinner size={13} label="Uploading image" />}
              {gids[0] ? 'Replace' : 'Add'}
              <input type="file" accept="image/*" className="sr-only" onChange={onPick} disabled={uploading} />
            </label>
            {gids[0] && (
              <button type="button" onClick={() => removeAt(gids[0])} className="min-h-9 px-3 rounded-lg text-xs font-semibold shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ background: 'var(--destructive-surface)', color: 'var(--destructive-foreground)' }}>
                Remove
              </button>
            )}
          </div>
        </div>
      ) : (
      <div
        className="flex flex-wrap gap-2.5"
        onDragOver={e => { if (dragIndex.current == null) { e.preventDefault(); setDropping(true) } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false) }}
        onDrop={onDropFiles}
      >
        {gids.map((gid, i) => (
          <div
            key={gid}
            className={`relative group ${reorderable ? 'pb-12' : ''}`}
            draggable={reorderable}
            onDragStart={() => { if (reorderable) { dragIndex.current = i; setDragging(i) } }}
            onDragEnd={() => { setDragging(null); setDragOver(null); dragIndex.current = null }}
            onDragOver={e => { if (reorderable) { e.preventDefault(); setDragOver(i) } }}
            onDrop={e => { if (reorderable) { e.preventDefault(); dropAt(i) } }}
            style={{ opacity: dragging === i ? 0.4 : 1, transition: 'opacity 0.15s' }}
          >
            {src(gid) ? (
              <button
                type="button"
                onClick={() => setLightbox(src(gid) ?? null)}
                aria-label={`Open image ${i + 1} preview`}
                className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cdnImg(src(gid), 96)}
                  width={96}
                  height={128}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={`w-24 h-32 rounded-xl object-contain border cursor-zoom-in transition-transform ${reorderable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  style={{ borderColor: dragOver === i ? 'var(--ring)' : 'var(--border)', background: 'var(--bg-muted)', outline: dragOver === i ? '2px solid var(--ring)' : 'none' }}
                />
              </button>
            ) : (
              <div className="w-24 h-32 rounded-xl flex flex-col items-center justify-center gap-1 border" style={{ background: 'var(--bg-muted)', borderColor: 'var(--border)', color: 'var(--text3)' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" /></svg>
                <span className="text-xs">saved</span>
              </div>
            )}

            {/* Position badge (multi) */}
            {multi && (
              <span className="absolute top-1.5 left-1.5 text-xs font-bold min-w-5 h-5 px-1 flex items-center justify-center rounded pointer-events-none" style={{ background: 'rgba(0,0,0,0.64)', color: '#fff' }}>{i + 1}</span>
            )}

            <button type="button" onClick={() => removeAt(gid)} aria-label={`Remove image ${i + 1}`} className="absolute -top-3 -right-3 w-11 h-11 rounded-full flex items-center justify-center transition-transform hover:scale-105 active:scale-95 shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2" style={{ background: 'var(--destructive-surface)', color: 'var(--destructive-foreground)' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>

            {reorderable && (
              <div className="absolute bottom-0 left-0 flex w-24 items-center justify-between" role="group" aria-label={`Reorder image ${i + 1}`}>
                <button type="button" onClick={() => moveImage(i, -1)} disabled={i === 0} aria-label={`Move image ${i + 1} left`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ borderColor: 'var(--border-control)', color: 'var(--text2)' }}>←</button>
                <button type="button" onClick={() => moveImage(i, 1)} disabled={i === gids.length - 1} aria-label={`Move image ${i + 1} right`} className="inline-flex h-11 w-11 items-center justify-center rounded-lg border disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ borderColor: 'var(--border-control)', color: 'var(--text2)' }}>→</button>
              </div>
            )}
          </div>
        ))}

        <label
          onDragOver={e => { e.preventDefault(); if (dragIndex.current == null) setDropping(true) }}
          onDragLeave={() => setDropping(false)}
          onDrop={onDropFiles}
          className="w-24 h-32 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors hover:border-solid focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2"
          style={{ borderColor: dropping ? 'var(--brand-primary)' : 'var(--border-mid)', background: dropping ? 'var(--brand-tint)' : 'transparent', color: dropping ? 'var(--text)' : 'var(--text3)' }}
        >
          {uploading ? (
            <Spinner size={22} label="Uploading image" />
          ) : (
            <>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
              <span className="text-xs font-medium text-center leading-tight px-1">{dropping ? 'Drop here' : multi ? 'Add / drop' : gids.length ? 'Replace' : 'Add / drop'}</span>
            </>
          )}
          <input type="file" accept="image/*" multiple={multi} className="sr-only" onChange={onPick} disabled={uploading} />
        </label>
      </div>
      )}

      {reorderable && <p className="text-xs" style={{ color: 'var(--text3)' }}>Drag images or use the arrow buttons to reorder. Open an image to enlarge it.</p>}
      <p className="sr-only" role="status" aria-live="polite">{reorderAnnouncement}</p>
      {error && <p className="text-xs" style={{ color: 'var(--error-text)' }}>{error}</p>}

      {/* Undo toasts */}
      {undos.map(u => (
        <div key={u.id} role="status" aria-live="polite" className="relative overflow-hidden flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)' }}>
          <span style={{ color: 'var(--text2)' }}>Image removed. Undo available for 10 seconds.</span>
          <button type="button" onClick={() => undo(u.id)} className="ml-auto min-h-11 px-2 font-bold transition-opacity hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ color: 'var(--text-link)' }}>Undo</button>
          <span className="cmf-countdown-bar absolute bottom-0 left-0 h-0.5" style={{ background: 'var(--brand-primary)' }} />
        </div>
      ))}

      {/* Keyboard-accessible lightbox with focus trap and Escape handling. */}
      <Modal open={Boolean(lightbox)} onClose={() => setLightbox(null)} title="Image preview" width={900}>
        {lightbox && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={lightbox} alt="Selected collection metafield" className="mx-auto rounded-xl object-contain" style={{ maxWidth: '100%', maxHeight: '72vh' }} />
        )}
      </Modal>
    </div>
  )
}
