import type React from 'react'
import { cn } from '@/lib/utils'
import type { CardProps } from '@/types/ui'

export type { CardProps, CardElevation } from '@/types/ui'

export function Card({ elevation = 'flat', className, children, ...props }: CardProps) {
  const elevations = {
    flat: 'bg-[var(--panel)] border border-[var(--border-soft)]',
    raised: 'bg-[var(--panel)] border border-[var(--border-soft)] shadow-md',
    overlay: 'bg-[var(--panel-2)] border border-[var(--border)] shadow-xl',
  }

  return (
    <div className={cn('rounded-[var(--radius)] overflow-hidden', elevations[elevation], className)} {...props}>
      {children}
    </div>
  )
}

export function CardHeader({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('px-4 py-3 border-b border-[var(--border-soft)] bg-[var(--panel-2)] font-display font-semibold text-[var(--text-h)]', className)} {...props}>
      {children}
    </div>
  )
}

export function CardContent({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('px-4 py-3.5 text-[var(--text)]', className)} {...props}>
      {children}
    </div>
  )
}

export function CardFooter({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('px-4 py-2.5 border-t border-[var(--border-soft)] bg-[var(--surface-2)] flex items-center gap-2', className)} {...props}>
      {children}
    </div>
  )
}
