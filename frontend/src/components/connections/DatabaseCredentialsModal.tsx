import { useEffect, useState } from 'react'
import { KeyRound, X, Trash2, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { schemaService } from '@/services/schema.service'
import toast from 'react-hot-toast'

interface DatabaseCredentialsModalProps {
  connId: string
  connName: string
  database: string
  onClose: () => void
  onSaved?: () => void | Promise<void>
}

export function DatabaseCredentialsModal({ connId, connName, database, onClose, onSaved }: DatabaseCredentialsModalProps) {
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [authSource, setAuthSource] = useState('')
  const [hasExisting, setHasExisting] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const cred = await schemaService.getDatabaseCredential(connId, database)
        if (cancelled) return
        if (cred) {
          setHasExisting(true)
          setUser(cred.user)
          setPassword('')
          setAuthSource(cred.authSource ?? '')
        }
      } catch (e) {
        if (!cancelled) {
          toast.error(`Failed to load credentials: ${e instanceof Error ? e.message : 'Unknown error'}`)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [connId, database])

  const handleSave = async () => {
    setSaving(true)
    try {
      await schemaService.saveDatabaseCredential(connId, database, user, password, authSource)
      toast.success(`Credentials saved for "${database}"`)
      await onSaved?.()
      onClose()
    } catch (e) {
      toast.error(`Failed to save credentials: ${e instanceof Error ? e.message : 'Unknown error'}`)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await schemaService.deleteDatabaseCredential(connId, database)
      toast.success(`Credentials removed for "${database}"`)
      await onSaved?.()
      onClose()
    } catch (e) {
      toast.error(`Failed to remove credentials: ${e instanceof Error ? e.message : 'Unknown error'}`)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="fixed z-[120] inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-[440px] max-w-[90vw] bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[var(--panel-2)] border-b border-[var(--border-soft)]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[var(--radius-xs)] bg-[var(--surface-active)] border border-[var(--border-soft)] flex items-center justify-center">
              <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
            </div>
            <h2 className="text-xs font-semibold text-foreground">Database Credentials</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Credentials for <span className="font-semibold text-foreground">{database}</span> on{' '}
            <span className="font-semibold text-foreground">{connName}</span>. These override connection-level authentication for this database.
          </p>

          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Username
                </label>
                <input
                  value={user}
                  onChange={(e) => setUser(e.target.value)}
                  placeholder="mongodb user"
                  className="w-full h-9 px-3 text-xs rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--panel)] text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={hasExisting ? 'Leave blank to keep stored' : 'mongodb password'}
                  className="w-full h-9 px-3 text-xs rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--panel)] text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                />
                {hasExisting && (
                  <p className="text-[11px] text-[var(--muted)]">
                    A password is already stored. Leave blank to keep it.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Auth Source
                </label>
                <input
                  value={authSource}
                  onChange={(e) => setAuthSource(e.target.value)}
                  placeholder="e.g. admin"
                  className="w-full h-9 px-3 text-xs rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--panel)] text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                />
                <p className="text-[11px] text-[var(--muted)]">
                  Optional. The authentication database (defaults to the connection's auth source).
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-3 bg-[var(--panel-2)] border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting || loading || !hasExisting}
            className={cn(
              'h-9 flex items-center gap-1.5 px-3 rounded-[var(--radius-sm)] border text-xs font-medium transition-colors',
              'border-[var(--danger)]/30 text-[var(--danger)] bg-[var(--danger)]/10 hover:bg-[var(--danger)]/20 disabled:opacity-40 disabled:cursor-not-allowed'
            )}
          >
            {deleting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Remove
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-[var(--radius-sm)] border border-[var(--border-soft)] bg-[var(--panel)] text-xs font-medium text-foreground hover:bg-[var(--surface-hover)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || loading}
              className={cn(
                'h-9 flex items-center gap-1.5 px-4 rounded-[var(--radius-sm)] font-semibold text-xs text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] shadow-[0_4px_14px_-2px_rgba(21,112,239,0.4)] hover:shadow-[0_6px_16px_-2px_rgba(21,112,239,0.5)] font-display transition-all',
                'disabled:opacity-50 disabled:cursor-not-allowed'
              )}
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Credentials
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}