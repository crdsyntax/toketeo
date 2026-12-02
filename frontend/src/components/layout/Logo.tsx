import { useId } from 'react'

interface LogoProps {
  size?: number
  className?: string
}

export function Logo({ size = 26, className }: LogoProps) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gradientId = `toketeo-brand-${rawId}`
  const glowId = `toketeo-glow-${rawId}`

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Toketeo Studio"
    >
      <defs>
        <linearGradient id={gradientId} x1="14" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="50%" stopColor="#1570ef" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
        <radialGradient id={glowId} cx="32" cy="24" r="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1570ef" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#1570ef" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Rounded Technical Plate */}
      <rect x="2" y="2" width="60" height="60" rx="14" fill="var(--panel, #ffffff)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="13.25"
        fill="none"
        stroke="var(--border, #eaecf0)"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="28" r="24" fill={`url(#${glowId})`} />

      {/* Top Database Disk */}
      <path
        d="M17 21 C17 17.5 23.7 15 32 15 C40.3 15 47 17.5 47 21 C47 24.5 40.3 27 32 27 C23.7 27 17 24.5 17 21 Z"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Middle Cylinder Wall */}
      <path
        d="M17 21 V32 C17 35.5 23.7 38 32 38 C40.3 38 47 35.5 47 32 V21"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Lower Cylinder Wall */}
      <path
        d="M17 32 V43 C17 46.5 23.7 49 32 49 C40.3 49 47 46.5 47 43 V32"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Dynamic Data / Node Connection Indicator */}
      <circle cx="44.5" cy="43.5" r="4.5" fill="#10b981" />
      <circle cx="44.5" cy="43.5" r="2" fill="#ffffff" />
    </svg>
  )
}
