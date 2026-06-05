'use client'

import { useState, useCallback } from 'react'
import CollectionList from './CollectionList'
import CreateCollectionForm from './CreateCollectionForm'

export type Mode =
  | { name: 'list' }
  | { name: 'create' }
  | { name: 'detail'; id: string; title: string }

export default function CollectionManager() {
  const [mode, setMode] = useState<Mode>({ name: 'list' })

  const openDetail = useCallback((c: { id: string; title: string }) => {
    setMode({ name: 'detail', id: c.id, title: c.title })
  }, [])
  const openList = useCallback(() => setMode({ name: 'list' }), [])
  const openCreate = useCallback(() => setMode({ name: 'create' }), [])

  return (
    <div className="space-y-5">
      {mode.name === 'list' && (
        <CollectionList onOpen={openDetail} onCreate={openCreate} />
      )}
      {mode.name === 'create' && (
        <CreateCollectionForm onBack={openList} onCreated={openDetail} />
      )}
      {mode.name === 'detail' && (
        <Placeholder label={`Detail view for ${mode.title} (Task 15)`} onBack={openList} />
      )}
    </div>
  )
}

function Placeholder({ label, onBack, onCreate }: { label: string; onBack?: () => void; onCreate?: () => void }) {
  return (
    <div className="rounded-xl border p-6 text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text2)' }}>
      <p>{label}</p>
      {onCreate && <button onClick={onCreate} className="mt-3 px-3 py-1.5 rounded-lg text-white text-xs font-semibold" style={{ background: 'var(--accent)' }}>Create collection</button>}
      {onBack && <button onClick={onBack} className="mt-3 px-3 py-1.5 rounded-lg text-xs font-semibold border" style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>← Back</button>}
    </div>
  )
}
