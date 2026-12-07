import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Loader2,
  RefreshCw,
  Server,
} from 'lucide-react'
import { cloudService } from '@/services/cloud.service'
import type { CloudConfigView, CloudMode, CloudStatusView } from '@/types/cloud'
import { cn } from '@/lib/utils'

type Busy = 'save' | 'test' | 'push' | 'pull' | null

interface Feedback {
  kind: 'ok' | 'error'
  text: string
}

interface Draft {
  mode: CloudMode
  baseUrl: string
  autoSync: boolean
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return 'Unknown cloud error'
  }
}

function formatSha(value: string): string {
  return value ? `${value.slice(0, 12)}…` : '—'
}

export function CloudSettingsPanel() {
  const [config, setConfig] = useState<CloudConfigView | null>(null)
  const [draft, setDraft] = useState<Draft>({ mode: 'local', baseUrl: '', autoSync: false })
  const [status, setStatus] = useState<CloudStatusView | null>(null)
  const [token, setToken] = useState('')
  const [clearToken, setClearToken] = useState(false)
  const [busy, setBusy] = useState<Busy>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  const load = useCallback(async () => {
    const [loadedConfig, loadedStatus] = await Promise.all([
      cloudService.getConfig(),
      cloudService.status(),
    ])
    setConfig(loadedConfig)
    setDraft({
      mode: loadedConfig.mode,
      baseUrl: loadedConfig.baseUrl,
      autoSync: loadedConfig.autoSync,
    })
    setStatus(loadedStatus)
  }, [])

  useEffect(() => {
    // The initial fetch resolves asynchronously; state updates happen after the
    // await, not synchronously during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load().catch((error: unknown) => {
      setFeedback({ kind: 'error', text: errorText(error) })
    })
  }, [load])

  const refreshStatus = useCallback(async () => {
    try {
      setStatus(await cloudService.status())
    } catch {
      // Status is advisory; the action result already carries the failure.
    }
  }, [])

  const save = useCallback(async () => {
    const saved = await cloudService.setConfig(
      {
        mode: draft.mode,
        baseUrl: draft.baseUrl,
        dbName: config?.dbName,
        autoSync: draft.autoSync,
        caPemPath: config?.caPemPath,
      },
      token.trim() ? token.trim() : null,
      clearToken,
    )
    setConfig(saved)
    setToken('')
    setClearToken(false)
    return saved
  }, [clearToken, config?.caPemPath, config?.dbName, draft, token])

  const runAction = useCallback(
    async (kind: Busy, action: () => Promise<Feedback>) => {
      setBusy(kind)
      setFeedback(null)
      try {
        const result = await action()
        setFeedback(result)
      } catch (error: unknown) {
        setFeedback({ kind: 'error', text: errorText(error) })
      } finally {
        setBusy(null)
        await refreshStatus()
      }
    },
    [refreshStatus],
  )

  const handleSave = () =>
    runAction('save', async () => {
      await save()
      return { kind: 'ok', text: 'Cloud settings saved.' }
    })

  const handleTest = () =>
    runAction('test', async () => {
      await save()
      const result = await cloudService.test()
      const version =
        result.remoteVersion === null ? 'no remote snapshot yet' : `remote version ${result.remoteVersion}`
      return {
        kind: 'ok',
        text: `Connected to ${result.service} (${version}, ${result.latencyMs} ms).`,
      }
    })

  const handlePush = () =>
    runAction('push', async () => {
      await save()
      const result = await cloudService.push()
      return {
        kind: 'ok',
        text: `Uploaded version ${result.version} (${result.bytes} bytes, ${formatSha(result.sha256)}).`,
      }
    })

  const handlePull = () =>
    runAction('pull', async () => {
      await save()
      const result = await cloudService.pull()
      if (!result.backupPath) {
        return { kind: 'ok', text: `Already up to date at version ${result.version}.` }
      }
      return {
        kind: 'ok',
        text: `Restored version ${result.version}. Toketeo will restart. Backup: ${result.backupPath}`,
      }
    })

  if (!config) {
    return (
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Cloud className="w-4 h-4" />
          Cloud database
        </h2>
        <p className="text-xs text-muted-foreground">Loading cloud settings…</p>
      </section>
    )
  }

  const isCloud = draft.mode === 'cloud'
  const disabled = !isCloud || busy !== null

  return (
    <section className="space-y-6" data-testid="cloud-settings">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Cloud className="w-4 h-4" />
          Cloud database
        </h2>
        <p className="text-xs text-muted-foreground">
          The local database stays authoritative. Cloud mode mirrors{' '}
          <span className="font-mono">{config.dbName}</span> to the dbhub server.
        </p>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground">Mode</label>
        <div className="flex gap-2">
          <button
            type="button"
            data-testid="cloud-mode-local"
            onClick={() => setDraft((current) => ({ ...current, mode: 'local' }))}
            className={cn(
              'px-4 py-2 rounded-lg text-sm font-medium border transition-colors',
              draft.mode === 'local'
                ? 'border-accent bg-accent-muted text-accent'
                : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted',
            )}
          >
            Local
          </button>
          <button
            type="button"
            data-testid="cloud-mode-cloud"
            onClick={() => setDraft((current) => ({ ...current, mode: 'cloud' }))}
            className={cn(
              'px-4 py-2 rounded-lg text-sm font-medium border transition-colors',
              draft.mode === 'cloud'
                ? 'border-accent bg-accent-muted text-accent'
                : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted',
            )}
          >
            Cloud
          </button>
        </div>
        <p className="text-[var(--ch-text-10)] text-muted-foreground/70">
          Local mode performs no network requests.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="cloud-base-url">
            Server URL
          </label>
          <input
            id="cloud-base-url"
            type="url"
            value={draft.baseUrl}
            onChange={(event) =>
              setDraft((current) => ({ ...current, baseUrl: event.target.value }))
            }
            spellCheck={false}
            className="w-full h-9 text-xs font-mono bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-[var(--text-h)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 focus:border-[var(--accent)] transition-all"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="cloud-token">
            Bearer token
          </label>
          <div className="flex gap-2">
            <input
              id="cloud-token"
              data-testid="cloud-token"
              type="password"
              value={token}
              onChange={(event) => {
                setToken(event.target.value)
                setClearToken(false)
              }}
              placeholder={config.hasToken ? '••••••••' : 'Paste token'}
              autoComplete="off"
              className="flex-1 h-9 text-xs font-mono bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-[var(--text-h)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 focus:border-[var(--accent)] transition-all"
            />
            {config.hasToken && (
              <button
                type="button"
                onClick={() => {
                  setClearToken(true)
                  setToken('')
                }}
                className={cn(
                  'text-xs px-3 py-1.5 rounded-md border transition-colors',
                  clearToken
                    ? 'border-destructive bg-destructive/10 text-destructive'
                    : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted',
                )}
              >
                {clearToken ? 'Will clear' : 'Clear'}
              </button>
            )}
          </div>
          <p className="text-[var(--ch-text-10)] text-muted-foreground/70">
            {config.hasToken
              ? 'A token is stored encrypted. Enter a new one to replace it.'
              : 'The token is encrypted at rest and never returned to the UI.'}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="cloud-db-name">
            Database name
          </label>
          <input
            id="cloud-db-name"
            type="text"
            value={config.dbName}
            readOnly
            className="w-full h-9 text-xs font-mono bg-muted border border-border rounded-md px-3 text-muted-foreground"
          />
        </div>

        <div className="flex items-center justify-between">
          <div>
            <label className="text-xs text-muted-foreground">Automatic sync</label>
            <p className="text-[var(--ch-text-10)] text-muted-foreground/70 mt-0.5">
              Pull once at startup and push five seconds after local writes.
            </p>
          </div>
          <button
            type="button"
            data-testid="cloud-auto-sync"
            onClick={() => setDraft((current) => ({ ...current, autoSync: !current.autoSync }))}
            className={cn(
              'text-xs px-3 py-1.5 rounded-md border transition-colors',
              draft.autoSync
                ? 'border-accent bg-accent-muted text-accent'
                : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted',
            )}
          >
            {draft.autoSync ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={busy !== null}
          className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
        >
          {busy === 'save' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          Save settings
        </button>
        <button
          type="button"
          data-testid="cloud-test"
          onClick={handleTest}
          disabled={disabled}
          className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-md border border-accent text-accent hover:bg-accent-muted transition-colors disabled:opacity-50"
        >
          {busy === 'test' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Server className="w-3.5 h-3.5" />}
          Test connection
        </button>
        <button
          type="button"
          data-testid="cloud-push"
          onClick={handlePush}
          disabled={disabled}
          className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
        >
          {busy === 'push' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
          Upload
        </button>
        <button
          type="button"
          data-testid="cloud-pull"
          onClick={handlePull}
          disabled={disabled}
          className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50"
        >
          {busy === 'pull' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudDownload className="w-3.5 h-3.5" />}
          Download
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'flex items-start gap-2 text-xs rounded-md border px-3 py-2',
            feedback.kind === 'error'
              ? 'border-destructive/40 bg-destructive/10 text-destructive'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
          )}
        >
          {feedback.kind === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Check className="w-4 h-4 shrink-0" />
          )}
          <span className="break-all">{feedback.text}</span>
        </div>
      )}

      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-foreground flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5" />
            Synchronisation status
          </h3>
          <button
            type="button"
            onClick={() => void refreshStatus()}
            className="text-[var(--ch-text-10)] px-2 py-1 rounded-md bg-muted text-muted-foreground hover:text-foreground transition-colors"
          >
            Refresh
          </button>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <dt className="text-muted-foreground">Last sync</dt>
          <dd className="text-foreground font-mono">
            {status?.lastSyncedAt || 'Never'}
          </dd>
          <dt className="text-muted-foreground">Local version</dt>
          <dd className="text-foreground font-mono">{status?.localVersion ?? 0}</dd>
          <dt className="text-muted-foreground">Remote version</dt>
          <dd className="text-foreground font-mono">
            {status?.remoteVersion === null || status?.remoteVersion === undefined
              ? 'Unknown'
              : status.remoteVersion}
          </dd>
          <dt className="text-muted-foreground">Local sha256</dt>
          <dd className="text-foreground font-mono">{formatSha(status?.localSha256 ?? '')}</dd>
          <dt className="text-muted-foreground">Remote sha256</dt>
          <dd className="text-foreground font-mono">{formatSha(status?.remoteSha256 ?? '')}</dd>
          <dt className="text-muted-foreground">Pending changes</dt>
          <dd className={status?.pendingChanges ? 'text-amber-500' : 'text-foreground'}>
            {status?.pendingChanges ? 'Yes' : 'No'}
          </dd>
        </dl>
        {status?.lastError && (
          <p role="alert" className="text-xs text-destructive break-all">
            {status.lastError}
          </p>
        )}
      </div>
    </section>
  )
}
