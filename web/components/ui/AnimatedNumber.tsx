'use client'

import { useEffect, useRef } from 'react'
import { useSpring, useMotionValueEvent } from 'framer-motion'

interface Props {
  value: number
  className?: string
  format?: (v: number) => string
}

/* Spring-driven count-up. Tabular mono so digits don't jitter (spec §6). */
export default function AnimatedNumber({ value, className = '', format }: Props) {
  const spring = useSpring(value, { stiffness: 180, damping: 26 })
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => { spring.set(value) }, [value, spring])

  useMotionValueEvent(spring, 'change', v => {
    if (ref.current) {
      ref.current.textContent = format ? format(v) : Math.round(v).toLocaleString()
    }
  })

  return (
    <span ref={ref} className={`mono-num ${className}`}>
      {format ? format(value) : Math.round(value).toLocaleString()}
    </span>
  )
}
