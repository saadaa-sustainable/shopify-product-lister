'use client'

import { useState, useCallback } from 'react'
import dynamic from 'next/dynamic'
import CollectionList from './CollectionList'
import { Spinner } from '@/components/ui'
import { PageHero } from '@/components/kit'
import { HistoryButton } from '@/components/history/HistoryButton'

const CreateCollectionForm = dynamic(() => import('./CreateCollectionForm'), {
  loading: () => <Spinner />,
  ssr: false,
})
const CollectionDetail = dynamic(() => import('./CollectionDetail'), {
  loading: () => <Spinner />,
  ssr: false,
})
const BulkEditor = dynamic(() => import('./BulkEditor'), {
  loading: () => <Spinner />,
  ssr: false,
})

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
    <div className="space-y-6">
      {/* The list renders its own full hero (with live art); the editors get a compact one. */}
      {mode.name !== 'list' && (
        <PageHero
          glyph="folder"
          kicker="Catalog · Collections"
          title="Collections"
          actions={<HistoryButton area="collections" title="Collections history" />}
        />
      )}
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
