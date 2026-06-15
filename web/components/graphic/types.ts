export interface ProductImage {
  gid: string
  id: string
  url: string
}

export interface Product {
  id: string
  title: string
  handle: string
  image: string | null
  images: ProductImage[]
  sku?: string
}

export interface UploadState {
  status: 'idle' | 'uploading' | 'done' | 'error'
  count: number
  total?: number
  error?: string
}
