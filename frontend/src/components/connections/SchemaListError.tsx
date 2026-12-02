import { AlertTriangle, KeyRound, RotateCw } from 'lucide-react'

interface SchemaListErrorProps {
  title: string
  error: unknown
  isRetrying?: boolean
  onRetry: () => void
  onCredentials?: () => void
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return 'Unknown error'
}

export function SchemaListError({
  title,
  error,
  isRetrying = false,
  onRetry,
  onCredentials,
}: SchemaListErrorProps) {
  const rawMsg = errorMessage(error)
  const isConnectionLost = rawMsg.toLowerCase().includes('not found')

  return (
    <div className="my-1.5 mr-1 rounded-[var(--radius-xs)] border border-destructive/25 bg-destructive/10 dark:bg-destructive/15 p-2.5 text-left shadow-xs transition-all space-y-2">
      <div className="flex items-center gap-1.5">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive dark:text-red-400" />
        <span className="text-xs font-semibold text-destructive dark:text-red-400">
          {title}
        </span>
      </div>

      <div className="rounded-[var(--radius-xs)] bg-[var(--surface)]/70 dark:bg-black/30 border border-destructive/15 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-[var(--text-h)] break-words select-text">
        {rawMsg}
      </div>

      {isConnectionLost && (
        <p className="text-[10.5px] font-sans text-[var(--muted)] leading-tight">
          La sesión de conexión no se encuentra activa en el backend. Pulsa reintentar para restablecer la conexión.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onRetry}
          disabled={isRetrying}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border border-[var(--border)] hover:border-[var(--accent)]/50 bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-h)] transition-all shadow-xs disabled:opacity-50 cursor-pointer active:scale-95"
        >
          <RotateCw className={`h-3 w-3 text-[var(--muted)] ${isRetrying ? 'animate-spin text-[var(--accent)]' : ''}`} />
          <span>{isRetrying ? 'Retrying…' : (isConnectionLost ? 'Reconnect / Retry' : 'Retry')}</span>
        </button>
        {onCredentials && (
          <button
            type="button"
            onClick={onCredentials}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border border-primary/30 hover:border-primary/50 bg-primary/10 hover:bg-primary/20 px-2.5 py-1 text-[11px] font-medium text-primary transition-all shadow-xs cursor-pointer active:scale-95"
          >
            <KeyRound className="h-3 w-3" />
            <span>Credentials</span>
          </button>
        )}
      </div>
    </div>
  )
}
