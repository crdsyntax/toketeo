import { Database, Check, Star } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Connection } from '@/types/database'

interface SchemaItemProps {
  conn: Connection
  schema: string
  isSelected?: boolean
  isDefault?: boolean
  onSelect: (conn: Connection, schema: string) => void
  onToggleDefault?: (conn: Connection, schema: string) => void
  onContextMenu?: (e: React.MouseEvent, conn: Connection, schema: string) => void
}

export function SchemaItem({ conn, schema, isSelected, isDefault, onSelect, onToggleDefault, onContextMenu }: SchemaItemProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 px-2 py-1.5 cursor-pointer rounded-[var(--radius-xs)] transition-all group select-none text-xs',
        isSelected
          ? 'bg-[var(--surface-active)] text-[var(--accent)] font-semibold shadow-xs'
          : 'text-[var(--text)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)]'
      )}
      onDoubleClick={() => onSelect(conn, schema)}
      onContextMenu={(e) => onContextMenu?.(e, conn, schema)}
      title="Double click to explore schema"
    >
      {isSelected ? (
        <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
      ) : (
        <Database className="w-3.5 h-3.5 text-[var(--muted-2)] group-hover:text-[var(--text-h)] transition-colors shrink-0" />
      )}
      <span className="font-mono truncate flex-1">
        {schema}
      </span>
      {onToggleDefault && (
        <button
          onClick={(e) => { e.stopPropagation(); onToggleDefault(conn, schema) }}
          className={cn(
            'p-0.5 rounded transition-colors shrink-0',
            isDefault ? 'opacity-100 text-amber-500' : 'opacity-0 group-hover:opacity-100 text-[var(--muted-2)]/50 hover:text-amber-500',
          )}
          title={isDefault ? 'Remove default' : 'Set as default database'}
        >
          <Star className="w-3.5 h-3.5" fill={isDefault ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  )
}
