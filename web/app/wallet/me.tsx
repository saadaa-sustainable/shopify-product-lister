'use client'

import { createContext, useContext, type ReactNode } from 'react'

/** Who is using Wallet, from the layout: the page hides what their role cannot do (the APIs enforce it). */
const Me = createContext({ role: '', email: '' })
export const useWalletMe = () => useContext(Me)
export const WalletMe = ({ value, children }: { value: { role: string; email: string }; children: ReactNode }) => <Me.Provider value={value}>{children}</Me.Provider>
