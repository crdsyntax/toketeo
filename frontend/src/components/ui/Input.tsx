import { forwardRef } from 'react'
import { cn } from '@/lib/utils'
import type { InputProps } from '@/types/ui'

export type { InputProps } from '@/types/ui'

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ error, label, className, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-')

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(
            'w-full h-9 px-3 text-[12.5px] rounded-[var(--radius-sm)] border bg-[var(--panel)] text-[var(--text-h)] placeholder:text-[var(--muted-2)] transition-all duration-150',
            'focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 focus:border-[var(--accent)]',
            error ? 'border-[var(--danger)] focus:ring-[var(--danger)]/25 focus:border-[var(--danger)]' : 'border-[var(--border)] hover:border-[var(--muted-2)]',
            'disabled:opacity-50 disabled:pointer-events-none',
            className,
          )}
          {...props}
        />
        {error && (
          <p className="text-xs text-red-500">{error}</p>
        )}
      </div>
    )
  },
)

Input.displayName = 'Input'
