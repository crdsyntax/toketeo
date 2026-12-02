import { forwardRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SelectProps } from '@/types/ui'

export type { SelectProps, SelectOption } from '@/types/ui'

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ options, placeholder, label, error, className, value, ...props }, ref) => {
    const selectId = props.id || label?.toLowerCase().replace(/\s+/g, '-')

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            value={value}
            className={cn(
              'w-full h-9 pl-3 pr-9 text-[12.5px] rounded-[var(--radius-sm)] border bg-[var(--panel)] text-[var(--text-h)] transition-all duration-150 appearance-none cursor-pointer',
              'focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 focus:border-[var(--accent)]',
              error ? 'border-[var(--danger)] focus:ring-[var(--danger)]/25 focus:border-[var(--danger)]' : 'border-[var(--border)] hover:border-[var(--muted-2)]',
              'disabled:opacity-50 disabled:pointer-events-none',
              !value && 'text-[var(--muted-2)]',
              className,
            )}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>{placeholder}</option>
            )}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted-2)] pointer-events-none" />
        </div>
        {error && (
          <p className="text-xs text-red-500">{error}</p>
        )}
      </div>
    )
  },
)

Select.displayName = 'Select'
