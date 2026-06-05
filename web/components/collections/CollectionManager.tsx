'use client'

import { useState, useCallback } from 'react'
import CollectionList from './CollectionList'
import CreateCollectionForm from './CreateCollectionForm'
import CollectionDetail from './CollectionDetail'
import BulkEditor from './BulkEditor'

export type Mode =
  | { name: 'list' }
  | { name: 'create' }
  | { name: 'detail'; id: string; title: string }
  | { name: 'bulk'; ids: string[] }

export default function CollectionManager({ role }: { role: string }) {
  const isAdmin = role === 'admin'
  const [mode, setMode] = useState<Mode>({ name: 'list' })

  const openDetail = useCallback((c: { id: string; title: string }) => {
    setMode({ name: 'detail', id: c.id, title: c.title })
  }, [])
  const openList = useCallback(() => setMode({ name: 'list' }), [])
  const openCreate = useCallback(() => { if (isAdmin) setMode({ name: 'create' }) }, [isAdmin])
  const openBulk = useCallback((ids: string[]) => { if (isAdmin && ids.length) setMode({ name: 'bulk', ids }) }, [isAdmin])

  return (
    <div className="space-y-5">
      {mode.name === 'list' && (
        <CollectionList onOpen={openDetail} onCreate={openCreate} onBulkEdit={isAdmin ? openBulk : undefined} canCreate={isAdmin} />
      )}
      {mode.name === 'create' && isAdmin && (
        <CreateCollectionForm onBack={openList} onCreated={openDetail} />
      )}
      {mode.name === 'detail' && (
        <CollectionDetail id={mode.id} title={mode.title} onBack={openList} />
      )}
      {mode.name === 'bulk' && isAdmin && (
        <BulkEditor ids={mode.ids} onBack={openList} onOpenDetail={openDetail} />
      )}
    </div>
  )
}
