import { AlertTriangle, CheckCircle2, Database, ExternalLink, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { HandoffBannerState } from '@/hooks/useToketeoHandoff'

interface HandoffToastProps {
  banner: HandoffBannerState | null
  onOpen: (connectionId?: string) => void
  onDismiss: () => void
}

export function HandoffToast({ banner, onOpen, onDismiss }: HandoffToastProps) {
  if (!banner) return null

  const isError = banner.status === 'error'
  const isConnected = banner.status === 'connected'

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg border px-4 py-3 shadow-lg backdrop-blur-md transition-all max-w-md',
        isError
          ? 'bg-destructive/15 border-destructive/40 text-destructive'
          : isConnected
            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
            : 'bg-surface border-border text-foreground',
      )}
    >
      <div className="shrink-0">
        {isError ? (
          <AlertTriangle className="h-4 w-4 text-destructive" />
        ) : isConnected ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
        ) : (
          <Database className="h-4 w-4 text-accent" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider">
            {isError ? `Error (${banner.code || 'HANDOFF'})` : '2Shell Handoff'}
          </span>
          {banner.connectionName && (
            <span className="truncate text-xs font-medium opacity-80">
              {banner.connectionName}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs opacity-90">{banner.message}</p>
      </div>

      {banner.connectionId && (
        <button
          type="button"
          onClick={() => onOpen(banner.connectionId)}
          className="inline-flex items-center gap-1 rounded border border-current/30 px-2 py-1 text-xs font-semibold hover:bg-white/10"
        >
          <ExternalLink className="h-3 w-3" />
          Abrir
        </button>
      )}

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso de handoff"
        className="rounded p-1 opacity-70 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
