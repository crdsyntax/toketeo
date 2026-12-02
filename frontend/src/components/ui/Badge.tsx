import { cn } from '@/lib/utils'
import type { BadgeProps } from '@/types/ui'

export type { BadgeProps, BadgeVariant, BadgeSize } from '@/types/ui'

export function Badge({ variant = 'default', size = 'md', className, children, ...props }: BadgeProps) {
  const variants = {
    default: 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)] border border-[color-mix(in_srgb,var(--accent)_35%,transparent)]',
    success: 'bg-[color-mix(in_srgb,var(--ok)_14%,transparent)] text-[var(--ok)] border border-[color-mix(in_srgb,var(--ok)_35%,transparent)]',
    warning: 'bg-[color-mix(in_srgb,var(--warn)_14%,transparent)] text-[var(--warn)] border border-[color-mix(in_srgb,var(--warn)_35%,transparent)]',
    error: 'bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-[var(--danger)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)]',
    info: 'bg-[color-mix(in_srgb,var(--info)_14%,transparent)] text-[var(--info)] border border-[color-mix(in_srgb,var(--info)_35%,transparent)]',
  }

  const sizes = {
    sm: 'px-1.5 py-0.5 text-[var(--ch-text-10)]',
    md: 'px-2 py-0.5 text-xs',
  }

  return (
    <span className={cn('inline-flex items-center rounded-[var(--radius-xs)] font-medium', variants[variant], sizes[size], className)} {...props}>
      {children}
    </span>
  )
}
