'use client'

import { Modal } from '@/components/ui/Modal'

interface LightboxProps {
  /** Image URL to show, or null when closed. */
  url: string | null
  onClose: () => void
}

export default function Lightbox({ url, onClose }: LightboxProps) {
  return (
    <Modal open={Boolean(url)} onClose={onClose} title="Image preview" width={960}>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="Selected product image" className="mx-auto rounded-xl object-contain" style={{ maxWidth: '100%', maxHeight: '74vh' }} />
      )}
    </Modal>
  )
}
