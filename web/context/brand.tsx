'use client'
import { createContext, useContext, ReactNode } from 'react'
import type { PublicBrand } from '@/lib/brands/types'

const Ctx = createContext<PublicBrand | null>(null)

export function BrandProvider({ value, children }: { value: PublicBrand; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useBrand(): PublicBrand {
  const b = useContext(Ctx)
  if (!b) throw new Error('useBrand must be inside BrandProvider')
  return b
}
