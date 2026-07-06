/*
 * Design v2 icon set — in-house 24px stroke icons.
 * Replaces emoji UI icons (spec §5). currentColor, 1.75px stroke.
 */
import type { SVGProps } from 'react'

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number
}

function base({ size = 16, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  }
}

export const IconUpload = (p: IconProps) => (
  <svg {...base(p)}><path d="M12 16V4m0 0 5 5m-5-5-5 5" /><path d="M4 20h16" /></svg>
)
export const IconFile = (p: IconProps) => (
  <svg {...base(p)}><path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z" /><path d="M14 3v4h4" /><path d="M9 13h6M9 17h4" /></svg>
)
export const IconSearch = (p: IconProps) => (
  <svg {...base(p)}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.8-3.8" /></svg>
)
export const IconRocket = (p: IconProps) => (
  <svg {...base(p)}><path d="M12 15c-2 0-3-1-3-3 0-4 3-8 3-8s3 4 3 8c0 2-1 3-3 3Z" /><path d="M9 12c-2 .5-3 2-3 5 2 0 3.5-.5 4.5-1.5M15 12c2 .5 3 2 3 5-2 0-3.5-.5-4.5-1.5" /><path d="M12 15v5" /></svg>
)
export const IconChart = (p: IconProps) => (
  <svg {...base(p)}><path d="M4 20V10M10 20V4M16 20v-8M21 20H3" /></svg>
)
export const IconCheck = (p: IconProps) => (
  <svg {...base(p)}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
)
export const IconX = (p: IconProps) => (
  <svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>
)
export const IconAlert = (p: IconProps) => (
  <svg {...base(p)}><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4.5" /><circle cx="12" cy="17.2" r="0.5" fill="currentColor" /></svg>
)
export const IconInfo = (p: IconProps) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><circle cx="12" cy="8" r="0.5" fill="currentColor" /></svg>
)
export const IconImage = (p: IconProps) => (
  <svg {...base(p)}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m5 18 5-5 3 3 3-3 3.5 3.5" /></svg>
)
export const IconCopy = (p: IconProps) => (
  <svg {...base(p)}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
)
export const IconTag = (p: IconProps) => (
  <svg {...base(p)}><path d="m3.5 12.5 8-8H20v8.5l-8 8a1.4 1.4 0 0 1-2 0l-6.5-6.5a1.4 1.4 0 0 1 0-2Z" /><circle cx="16" cy="8" r="1.2" /></svg>
)
export const IconUsers = (p: IconProps) => (
  <svg {...base(p)}><circle cx="9" cy="8.5" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.5a3.5 3.5 0 0 1 0 6M18.5 14.7c1.9.9 3 2.6 3 5.3" /></svg>
)
export const IconSettings = (p: IconProps) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M19 12c0-.6.5-1.2 1-1.6-.2-.9-.6-1.8-1.1-2.6-.6.2-1.4.2-1.9-.2-.4-.5-.5-1.2-.2-1.9-.8-.5-1.6-.9-2.6-1.1-.4.6-1 1-1.6 1s-1.2-.4-1.6-1c-.9.2-1.8.6-2.6 1.1.2.7.2 1.4-.2 1.9-.5.4-1.3.5-1.9.2-.5.8-.9 1.7-1.1 2.6.5.4 1 1 1 1.6s-.5 1.2-1 1.6c.2.9.6 1.8 1.1 2.6.6-.2 1.4-.2 1.9.2.4.5.5 1.2.2 1.9.8.5 1.6.9 2.6 1.1.4-.6 1-1 1.6-1s1.2.4 1.6 1c.9-.2 1.8-.6 2.6-1.1-.2-.7-.2-1.4.2-1.9.5-.4 1.3-.5 1.9-.2.5-.8.9-1.7 1.1-2.6-.5-.4-1-1-1-1.6Z" /></svg>
)
export const IconSun = (p: IconProps) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
)
export const IconMoon = (p: IconProps) => (
  <svg {...base(p)}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" /></svg>
)
export const IconLogout = (p: IconProps) => (
  <svg {...base(p)}><path d="M14 4h-8a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8" /><path d="M10 12h10m0 0-3.5-3.5M20 12l-3.5 3.5" /></svg>
)
export const IconMenu = (p: IconProps) => (
  <svg {...base(p)}><path d="M4 7h16M4 12h16M4 17h16" /></svg>
)
export const IconChevronDown = (p: IconProps) => (
  <svg {...base(p)}><path d="m6 9.5 6 6 6-6" /></svg>
)
export const IconChevronRight = (p: IconProps) => (
  <svg {...base(p)}><path d="m9.5 6 6 6-6 6" /></svg>
)
export const IconArrowRight = (p: IconProps) => (
  <svg {...base(p)}><path d="M4 12h16m0 0-6-6m6 6-6 6" /></svg>
)
export const IconTrash = (p: IconProps) => (
  <svg {...base(p)}><path d="M4.5 6.5h15M9 6V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V6" /><path d="M6.5 6.5 7.5 20a1 1 0 0 0 1 .9h7a1 1 0 0 0 1-.9l1-13.5" /><path d="M10 10.5v6M14 10.5v6" /></svg>
)
export const IconPlus = (p: IconProps) => (
  <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>
)
export const IconRefresh = (p: IconProps) => (
  <svg {...base(p)}><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" /></svg>
)
export const IconLoader = (p: IconProps) => (
  <svg {...base(p)}><path d="M12 3a9 9 0 1 0 9 9" /></svg>
)
export const IconZap = (p: IconProps) => (
  <svg {...base(p)}><path d="M13 2 4.5 13.5H11L9.5 22 19 10.5h-6.5L13 2Z" /></svg>
)
export const IconShield = (p: IconProps) => (
  <svg {...base(p)}><path d="M12 3 5 5.5V11c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V5.5L12 3Z" /><path d="m9 11.5 2.2 2.2L15.5 9" /></svg>
)
export const IconLayers = (p: IconProps) => (
  <svg {...base(p)}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m4.5 12.5 7.5 4.2 7.5-4.2" /><path d="m4.5 16.5 7.5 4.2 7.5-4.2" /></svg>
)
