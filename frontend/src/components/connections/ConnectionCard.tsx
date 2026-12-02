import { useState, useRef, useEffect } from 'react'
import { Download, Edit2, Trash2, Link as LinkIcon, Loader2, Zap, Unplug, AlertCircle, CheckCircle2, X, Server, Database, Shield, Lock, MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DatabaseType, Environment } from '@/types/database'
import type { Connection } from '@/types/database'
import { useAppStore } from '@/store/useAppStore'
import { getEngineConfig } from '@/lib/engine-icons'

interface ConnectionCardProps {
  connection: Connection
  onEdit: (conn: Connection) => void
  onDelete: (id: string) => void
  onConnect: (conn: Connection) => void
  onTest?: (conn: Connection) => void
  onDisconnect?: (id: string) => void
  onExport?: (conn: Connection) => void
  isConnecting?: boolean
  isTesting?: boolean
  isActive?: boolean
  viewMode?: 'grid' | 'list'
}

function EnvChip({ env }: { env?: Environment | string }) {
  if (!env) return null
  const isPrd = env === Environment.PRODUCTION || env === 'production'
  const isStg = env === Environment.STAGING || env === 'staging'
  const isDev = env === Environment.DEVELOPMENT || env === 'development'
  const isLocal = env === Environment.LOCAL || env === 'local'
  const label = isPrd ? 'PRD' : isStg ? 'STG' : isDev ? 'DEV' : isLocal ? 'LOC' : env.slice(0, 3).toUpperCase()
  return (
    <span className={cn(
      'text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-[var(--radius-xs)] border shrink-0 uppercase tracking-wide',
      isPrd && 'text-[var(--danger)] bg-[var(--danger)]/10 border-[var(--danger)]/30',
      isStg && 'text-[var(--warn)] bg-[var(--warn)]/10 border-[var(--warn)]/30',
      isDev && 'text-[var(--accent)] bg-[var(--accent)]/10 border-[var(--accent)]/30',
      isLocal && 'text-[#a855f7] bg-[#a855f7]/10 border-[#a855f7]/30',
      !isPrd && !isStg && !isDev && !isLocal && 'text-[var(--muted-2)] bg-[var(--surface-2)] border-[var(--border-soft)]',
    )}>
      {label}
    </span>
  )
}

export function ConnectionCard({
  connection,
  onEdit,
  onDelete,
  onConnect,
  onTest,
  onExport,
  isConnecting,
  isTesting,
  onDisconnect,
  isActive,
  viewMode = 'grid',
}: ConnectionCardProps) {
  const miniToast = useAppStore((state) => state.miniToasts[connection.id])
  const clearMiniToast = useAppStore((state) => state.clearMiniToast)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [menuOpen])

  const engineConfig = getEngineConfig(connection.type as DatabaseType)
  const EngineIcon = engineConfig.icon

  // Dense list view presentation
  if (viewMode === 'list') {
    return (
      <div className="flex flex-col w-full">
        <div
          onDoubleClick={() => onConnect(connection)}
          className={cn(
            'group relative w-full min-w-0 cursor-pointer overflow-hidden flex items-center gap-3 px-3.5 py-2 rounded-[var(--radius-sm)] bg-[var(--panel)] border transition-all duration-150',
            isActive
              ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/30 shadow-xs'
              : 'border-[var(--border)] hover:border-[var(--border-soft)] hover:bg-[var(--surface-hover)]',
            connection.environment === Environment.PRODUCTION &&
              'before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:bg-[var(--danger)] before:rounded-r-full',
          )}
        >
          <span className={cn(
            'w-2 h-2 rounded-full shrink-0',
            isActive ? 'bg-[var(--ok)] ring-2 ring-[var(--ok)]/20 shadow-[0_0_6px_var(--ok)]' : 'bg-[var(--muted-2)]/30'
          )} />

          <div className={cn('flex items-center justify-center w-6 h-6 rounded-[var(--radius-xs)] shrink-0', engineConfig.bgClass)}>
            <EngineIcon className={cn('w-3.5 h-3.5', engineConfig.textClass)} />
          </div>

          <div className="w-36 sm:w-44 min-w-0 shrink-0">
            <span className="font-semibold text-xs text-[var(--text-h)] truncate block group-hover:text-[var(--accent)] transition-colors">
              {connection.name}
            </span>
          </div>

          <div className="w-12 shrink-0">
            <EnvChip env={connection.environment} />
          </div>

          <div className="flex-1 min-w-0 hidden md:flex items-center gap-1.5 text-xs font-mono text-[var(--muted)]">
            <Server className="w-3 h-3 text-[var(--muted-2)] shrink-0" />
            <span className="truncate">{connection.host}:{connection.port}</span>
          </div>

          <div className="w-32 min-w-0 hidden lg:flex items-center gap-1.5 text-xs font-mono text-[var(--muted-2)]">
            <Database className="w-3 h-3 text-[var(--muted-2)] shrink-0" />
            <span className="truncate">{connection.database || connection.defaultDatabase || '—'}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className={cn('text-[9.5px] font-mono font-semibold px-1.5 py-0.2 rounded-[var(--radius-xs)] border', engineConfig.bgClass, engineConfig.textClass, engineConfig.borderClass)}>
              {connection.type.toUpperCase()}
            </span>
            {connection.ssh && (
              <span className="text-[9.5px] font-mono text-[#0284c7] dark:text-[#38bdf8] px-1.5 py-0.2 rounded-[var(--radius-xs)] bg-[#0284c7]/10 border border-[#0284c7]/30">
                SSH
              </span>
            )}
            {connection.ssl && (
              <span className="text-[9.5px] font-mono text-[var(--ok)] px-1.5 py-0.2 rounded-[var(--radius-xs)] bg-[var(--ok)]/10 border border-[var(--ok)]/30">
                SSL
              </span>
            )}
          </div>

          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            {isActive && onDisconnect ? (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onDisconnect(connection.id); }}
                disabled={isConnecting || isTesting}
                className="h-6 px-2 rounded-[var(--radius-xs)] border border-[var(--danger)]/30 text-[var(--danger)] bg-[var(--danger)]/10 hover:bg-[var(--danger)]/20 text-[11px] font-medium transition-colors flex items-center gap-1"
              >
                <Unplug className="w-3 h-3" /> Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onConnect(connection); }}
                disabled={isConnecting || isTesting}
                className="h-6 px-2.5 rounded-[var(--radius-xs)] text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[11px] font-semibold transition-colors flex items-center gap-1"
              >
                {isConnecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <LinkIcon className="w-3 h-3" />} Connect
              </button>
            )}

            {onTest && !isActive && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onTest(connection); }}
                disabled={isConnecting || isTesting}
                className="h-6 px-2 rounded-[var(--radius-xs)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-h)] bg-[var(--panel)] hover:bg-[var(--surface-hover)] text-[11px] font-medium transition-colors hidden sm:flex items-center gap-1"
              >
                <Zap className="w-3 h-3" /> Test
              </button>
            )}

            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onEdit(connection); }}
              className="p-1 rounded text-[var(--muted-2)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] transition-colors"
              title="Edit"
            >
              <Edit2 className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDelete(connection.id); }}
              className="p-1 rounded text-[var(--muted-2)] hover:text-[var(--danger)] hover:bg-[var(--danger)]/10 transition-colors"
              title="Delete"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {miniToast && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'mt-1 mx-1 p-2 rounded-[var(--radius-xs)] border text-xs flex items-start gap-2 shadow-xs animate-in fade-in duration-150',
              miniToast.type === 'success'
                ? 'bg-[var(--ok)]/10 border-[var(--ok)]/30 text-[var(--ok)]'
                : 'bg-[var(--danger)]/10 border-[var(--danger)]/30 text-[var(--danger)]'
            )}
          >
            {miniToast.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 font-medium leading-snug break-words">
              {miniToast.text}
            </span>
            <button
              type="button"
              onClick={() => clearMiniToast(connection.id)}
              className="p-0.5 opacity-60 hover:opacity-100 rounded transition-opacity shrink-0"
              aria-label="Dismiss alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    )
  }

  // Refined high-density grid card
  return (
    <div
      onDoubleClick={() => onConnect(connection)}
      className={cn(
        'group relative w-full min-w-0 cursor-pointer overflow-hidden flex flex-col justify-between rounded-[var(--radius-sm)] bg-[var(--panel)] border transition-all duration-150',
        isActive
          ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/30 shadow-xs'
          : 'border-[var(--border)] hover:border-[var(--border-soft)] hover:shadow-xs',
        connection.environment === Environment.PRODUCTION &&
          'before:absolute before:left-0 before:top-2.5 before:bottom-2.5 before:w-[3px] before:bg-[var(--danger)] before:rounded-r-full',
      )}
    >
      <div className="p-3.5 sm:p-4 flex flex-col gap-2.5 flex-1 min-h-0">
        {/* Top Header Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className={cn('flex items-center justify-center w-8 h-8 rounded-[var(--radius-xs)] shrink-0', engineConfig.bgClass)}>
              <EngineIcon className={cn('w-4 h-4', engineConfig.textClass)} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-xs tracking-tight text-[var(--text-h)] truncate group-hover:text-[var(--accent)] transition-colors leading-snug">
                {connection.name}
              </h3>
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted)] font-mono truncate mt-0.5">
                <span className="truncate">{connection.host}:{connection.port}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isActive ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-mono font-medium bg-[var(--ok)]/10 text-[var(--ok)] border border-[var(--ok)]/25">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--ok)] animate-pulse" />
                Active
              </span>
            ) : null}
            <EnvChip env={connection.environment} />
            {connection.readOnly && (
              <span className="text-[9px] font-mono font-semibold px-1 py-0.2 rounded-[var(--radius-xs)] bg-[var(--surface-2)] text-[var(--muted-2)] border border-[var(--border-soft)] uppercase">
                RO
              </span>
            )}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setMenuOpen((v) => !v); }}
                disabled={isConnecting || isTesting}
                className="w-6 h-6 flex items-center justify-center rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] transition-colors"
                title="Options"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 w-40 py-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--panel)] shadow-xl z-30 animate-in fade-in slide-in-from-top-1 duration-150">
                  {onExport && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onExport(connection); setMenuOpen(false); }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" /> Export
                    </button>
                  )}
                  <button
                    onClick={(e) => { e.stopPropagation(); onEdit(connection); setMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <div className="my-1 border-t border-[var(--border-soft)]" />
                  <button
                    onClick={(e) => { e.stopPropagation(); onDelete(connection.id); setMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--danger)] hover:bg-[var(--danger)]/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Database & Badges Row */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-soft)]/60 text-[11px]">
          <div className="flex items-center gap-1.5 text-[var(--muted-2)] font-mono truncate min-w-0">
            <Database className="w-3 h-3 text-[var(--muted-2)] shrink-0" />
            <span className="truncate">{connection.database || connection.defaultDatabase || 'default'}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className={cn('text-[9.5px] font-mono font-semibold px-1.5 py-0.2 rounded-[var(--radius-xs)] border', engineConfig.bgClass, engineConfig.textClass, engineConfig.borderClass)}>
              {connection.type.toUpperCase()}
            </span>
            {connection.ssh && (
              <span className="inline-flex items-center gap-0.5 text-[9.5px] font-mono font-medium text-[#0284c7] dark:text-[#38bdf8] px-1.5 py-0.2 rounded-[var(--radius-xs)] bg-[#0284c7]/10 border border-[#0284c7]/30">
                <Shield className="w-2.5 h-2.5" />
                SSH
              </span>
            )}
            {connection.ssl && (
              <span className="inline-flex items-center gap-0.5 text-[9.5px] font-mono font-medium text-[var(--ok)] px-1.5 py-0.2 rounded-[var(--radius-xs)] bg-[var(--ok)]/10 border border-[var(--ok)]/30">
                <Lock className="w-2.5 h-2.5" />
                SSL
              </span>
            )}
          </div>
        </div>

        {/* MiniToast Alert */}
        {miniToast && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'mt-1 p-2 rounded-[var(--radius-xs)] border text-xs flex items-start gap-2 shadow-xs animate-in fade-in duration-150',
              miniToast.type === 'success'
                ? 'bg-[var(--ok)]/10 border-[var(--ok)]/30 text-[var(--ok)]'
                : 'bg-[var(--danger)]/10 border-[var(--danger)]/30 text-[var(--danger)]'
            )}
          >
            {miniToast.type === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 font-medium leading-snug break-words max-h-20 overflow-y-auto">
              {miniToast.text}
            </span>
            <button
              type="button"
              onClick={() => clearMiniToast(connection.id)}
              className="p-0.5 opacity-60 hover:opacity-100 rounded transition-opacity shrink-0"
              aria-label="Dismiss alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Integrated Action Row */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-t border-[var(--border-soft)] bg-[var(--panel-2)]/40">
        <div className="flex items-center gap-2">
          {isActive && onDisconnect ? (
            <button
              type="button"
              onClick={() => onDisconnect(connection.id)}
              disabled={isConnecting || isTesting}
              className={cn(
                'h-7 px-2.5 rounded-[var(--radius-xs)] border text-xs font-medium transition-colors flex items-center gap-1.5',
                'border-[var(--danger)]/30 text-[var(--danger)] bg-[var(--danger)]/10 hover:bg-[var(--danger)]/20',
                (isConnecting || isTesting) && 'opacity-60 cursor-not-allowed'
              )}
            >
              <Unplug className="w-3 h-3 shrink-0" /> Disconnect
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onConnect(connection)}
              disabled={isConnecting || isTesting}
              className={cn(
                'h-7 px-3 rounded-[var(--radius-xs)] text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-all flex items-center gap-1.5',
                (isConnecting || isTesting) && 'opacity-60 cursor-not-allowed'
              )}
            >
              {isConnecting ? (
                <><Loader2 className="w-3 h-3 shrink-0 animate-spin" /> <span>Connecting...</span></>
              ) : (
                <><LinkIcon className="w-3 h-3 shrink-0" /> Connect</>
              )}
            </button>
          )}

          {onTest && !isActive && (
            <button
              type="button"
              onClick={() => onTest(connection)}
              disabled={isConnecting || isTesting}
              className={cn(
                'h-7 px-2.5 rounded-[var(--radius-xs)] border text-xs font-medium transition-colors flex items-center gap-1',
                'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-h)] bg-[var(--panel)] hover:bg-[var(--surface-hover)]',
                (isConnecting || isTesting) && 'opacity-60 cursor-not-allowed'
              )}
            >
              {isTesting ? (
                <><Loader2 className="w-3 h-3 shrink-0 animate-spin text-[var(--accent)]" /> <span>Testing...</span></>
              ) : (
                <><Zap className="w-3 h-3 shrink-0" /> Test</>
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onEdit(connection)}
          className="p-1 rounded text-[var(--muted-2)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] transition-colors"
          title="Edit connection"
        >
          <Edit2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  )
}
