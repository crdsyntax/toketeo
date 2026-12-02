import { forwardRef } from 'react'
import { cn } from '@/lib/utils'
import type { ButtonProps } from '@/types/ui'

export type { ButtonProps, ButtonVariant, ButtonSize } from '@/types/ui'

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, disabled, children, className, ...props }, ref) => {
    const base = 'inline-flex items-center justify-center rounded-[var(--radius-sm)] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] disabled:opacity-50 disabled:pointer-events-none select-none font-display'

    const variants = {
      primary: 'bg-[var(--accent)] text-white font-semibold hover:bg-[var(--accent-hover)] active:translate-y-px shadow-[0_4px_14px_-2px_rgba(21,112,239,0.4)] hover:shadow-[0_6px_16px_-2px_rgba(21,112,239,0.5)] transition-all',
      secondary: 'bg-[var(--panel)] border border-[var(--border)] text-[var(--text-h)] hover:bg-[var(--surface-hover)] active:translate-y-px',
      ghost: 'text-[var(--muted)] hover:bg-[var(--surface-active)] hover:text-[var(--text-h)] active:translate-y-px',
      outline: 'border border-[var(--border)] text-[var(--text-h)] hover:border-[var(--accent)] hover:bg-[var(--surface-active)] active:translate-y-px',
      destructive: 'bg-[var(--danger)] text-white hover:opacity-90 active:translate-y-px',
    }

    const sizes = {
      sm: 'h-7.5 px-2.5 text-[11px] gap-1.5',
      md: 'h-9 px-3.5 text-xs gap-2',
      lg: 'h-11 px-5 text-sm gap-2.5',
    }

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(base, variants[variant], sizes[size], className)}
        {...props}
      >
        {loading && (
          <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        )}
        {children}
      </button>
    )
  },
)

Button.displayName = 'Button'
