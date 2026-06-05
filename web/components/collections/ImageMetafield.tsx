'use client'

import { useState } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'

interface Props {
  multi: boolean
  // value: single GID string, or array of GID strings for multi
  value: string | string[]
  // previews: map of GID -> url (best-effort; may be empty for freshly stored)
  previews: Record<string, string>
  onChange: (value: string | string[], newPreviews: Record<string, string>) => void
}

export default function ImageMetafield({ multi, value, previews, onChange }: Props) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const gids: string[] = multi ? (Array.isArray(value) ? value : []) : value ? [value as string] : []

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
      if (multi) {
        onChange([...gids, ...uploaded.map(u => u.gid)], newPreviews)
      } else {
        onChange(uploaded[0].gid, newPreviews)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  function removeAt(gid: string) {
    if (multi) onChange(gids.filter(g => g !== gid), previews)
    else onChange('', previews)
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {gids.map(gid => (
          <div key={gid} className="relative">
            {previews[gid] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previews[gid]} alt="" className="w-16 h-16 rounded-lg object-cover" />
            ) : (
              <div className="w-16 h-16 rounded-lg flex items-center justify-center text-[9px] text-center px-1" style={{ background: 'var(--surface2)', color: 'var(--text3)' }}>uploaded ✓</div>
            )}
            <button type="button" onClick={() => removeAt(gid)} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full text-white text-xs" style={{ background: '#ef4444' }}>×</button>
          </div>
        ))}
        <label className="w-16 h-16 rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer text-lg" style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}>
          {uploading ? '⏳' : '＋'}
          <input type="file" accept="image/*" multiple={multi} className="hidden" onChange={handleFiles} disabled={uploading} />
        </label>
      </div>
      {error && <p className="text-xs" style={{ color: 'var(--error)' }}>{error}</p>}
    </div>
  )
}
