import { X, Shield, Loader2, Database, Globe, Check, AlertTriangle, Terminal, RefreshCw, Server, Cpu, Lock, Key, Eye, EyeOff, Clock, Minimize2, Maximize2, FolderOpen } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DatabaseType, Environment, SshAuthType } from '@/types/database'
import type { Connection, CreateConnectionDto, SshConfig } from '@/types/database'
import { useState, useEffect } from 'react'
import { connectionService } from '@/services/connection.service'
import { useDraggablePanel } from '@/hooks/useDraggablePanel'

interface ConnectionModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (payload: CreateConnectionDto) => void
  onTest: (payload: CreateConnectionDto) => void
  editingConnection: Connection | null
  isSaving: boolean
  isTesting: boolean
  testMessage: { type: 'success' | 'error', text: string } | null
}

const INITIAL_FORM: CreateConnectionDto = {
  name: '',
  type: DatabaseType.MARIADB,
  environment: Environment.DEVELOPMENT,
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: '',
  database: '',
  authEnabled: true,
  authSource: '',
  replicaSet: '',
  directConnection: true,
  ssl: 'false',
  readOnly: false,
  maxPoolSize: 2,
  idleTimeout: 600,
  acquireTimeout: 30,
  maxLifetime: 28800,
  keepAlive: 0,
  metadataCacheTtl: 300,
}

export function ConnectionModal({
  isOpen, onClose, onSave, onTest, editingConnection, isSaving, isTesting, testMessage
}: ConnectionModalProps) {
  const [activeTab, setActiveTab] = useState<'general' | 'ssh' | 'pool'>('general')
  const [form, setForm] = useState<CreateConnectionDto>(INITIAL_FORM)
  const [showPassword, setShowPassword] = useState(false)
  const [isLoadingConnection, setIsLoadingConnection] = useState(false)
  const [showSshPassword, setShowSshPassword] = useState(false)
  const [showSshPassphrase, setShowSshPassphrase] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)
  const { pos, handleMouseDown } = useDraggablePanel(320, 60)

  useEffect(() => {
    if (!isOpen) return;

    const resetForm = () => {
      setForm(INITIAL_FORM)
      setIsLoadingConnection(false)
      setShowPassword(false)
      setShowSshPassword(false)
      setShowSshPassphrase(false)
      setActiveTab('general')
    }

    if (!editingConnection) {
      resetForm()
      return
    }

    let cancelled = false

    const loadConnection = async () => {
      setIsLoadingConnection(true)
      try {
        const fullConnection = await connectionService.getOne(editingConnection.id)
        if (cancelled) return

        const editData: CreateConnectionDto = {
          name: fullConnection.name,
          type: fullConnection.type,
          environment: fullConnection.environment,
          host: fullConnection.host,
          port: fullConnection.port,
          user: fullConnection.user,
          password: '',
          database: fullConnection.database || '',
          authEnabled: fullConnection.authEnabled ?? true,
          authSource: fullConnection.authSource || '',
          replicaSet: fullConnection.replicaSet || '',
          directConnection: fullConnection.directConnection ?? true,
          ssl: fullConnection.ssl || 'false',
          readOnly: fullConnection.readOnly ?? false,
          maxPoolSize: fullConnection.maxPoolSize ?? 2,
          idleTimeout: fullConnection.idleTimeout ?? 600,
          acquireTimeout: fullConnection.acquireTimeout ?? 30,
          maxLifetime: fullConnection.maxLifetime ?? 28800,
          keepAlive: fullConnection.keepAlive ?? 0,
          metadataCacheTtl: fullConnection.metadataCacheTtl ?? 300,
          ssh: fullConnection.ssh ? {
            ...fullConnection.ssh,
            password: '',
            privateKey: '',
            passphrase: '',
            authType: fullConnection.ssh.authType || SshAuthType.PASSWORD
          } : undefined,
        }

        setForm(editData)
      } catch {
        const editData: CreateConnectionDto = {
          name: editingConnection.name,
          type: editingConnection.type,
          environment: editingConnection.environment,
          host: editingConnection.host,
          port: editingConnection.port,
          user: editingConnection.user,
          password: '',
          database: editingConnection.database || '',
          authEnabled: editingConnection.authEnabled ?? true,
          authSource: editingConnection.authSource || '',
          replicaSet: editingConnection.replicaSet || '',
          directConnection: editingConnection.directConnection ?? true,
          ssl: editingConnection.ssl || 'false',
          readOnly: editingConnection.readOnly ?? false,
          maxPoolSize: editingConnection.maxPoolSize ?? 2,
          idleTimeout: editingConnection.idleTimeout ?? 600,
          acquireTimeout: editingConnection.acquireTimeout ?? 30,
          maxLifetime: editingConnection.maxLifetime ?? 28800,
          keepAlive: editingConnection.keepAlive ?? 0,
          metadataCacheTtl: editingConnection.metadataCacheTtl ?? 300,
          ssh: editingConnection.ssh ? {
            ...editingConnection.ssh,
            password: '',
            privateKey: '',
            passphrase: '',
            authType: editingConnection.ssh.authType || SshAuthType.PASSWORD
          } : undefined,
        }

        setForm(editData)
      } finally {
        if (!cancelled) {
          setIsLoadingConnection(false)
        }
      }
    }

    loadConnection()

    return () => {
      cancelled = true
    }
  }, [isOpen, editingConnection]);

  if (!isOpen) return null

  const updateSsh = (updates: Partial<SshConfig>) => {
    setForm(prev => ({
      ...prev,
      ssh: {
        ...(prev.ssh || { host: '', port: 22, user: '', authType: SshAuthType.PASSWORD }),
        ...updates
      }
    }))
  }

  const toggleSsh = (enabled: boolean) => {
    setForm(prev => ({
      ...prev,
      ssh: enabled ? (prev.ssh || { host: '', port: 22, user: '', authType: SshAuthType.PASSWORD }) : undefined
    }))
  }

  if (isMinimized) {
    return (
      <div className="fixed z-[210]" style={{ left: pos.x, top: pos.y }} onMouseDown={handleMouseDown}>
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] shadow-2xl p-3 flex items-center gap-3 min-w-[220px]" data-drag-handle>
          <Database className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-foreground truncate">
              {editingConnection ? 'Edit Connection' : 'New Connection'}
            </p>
            <p className="text-[11px] text-[var(--muted)] truncate">{form.name || 'Unnamed'}</p>
          </div>
          <button
            onClick={() => setIsMinimized(false)}
            className="p-1 hover:bg-[var(--surface-hover)] rounded-[var(--radius-xs)] shrink-0 text-[var(--muted)] hover:text-foreground"
            title="Expand"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            className="p-1 hover:bg-[var(--surface-hover)] rounded-[var(--radius-xs)] shrink-0 text-[var(--muted)] hover:text-foreground"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed z-50 w-[580px] max-w-[95vw]" style={{ left: pos.x, top: pos.y }} onMouseDown={handleMouseDown}>
      <div className="bg-[var(--panel)] border border-[var(--border)] shadow-2xl rounded-[var(--radius)] overflow-hidden flex flex-col max-h-[85vh]">

        <div className="p-4 border-b border-[var(--border-soft)] flex items-center justify-between bg-[var(--panel-2)] cursor-grab active:cursor-grabbing" data-drag-handle>
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--surface-active)] border border-[var(--border-soft)] flex items-center justify-center">
              <Database className="w-4 h-4 text-[var(--accent)]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                {editingConnection ? `Edit ${editingConnection.name}` : 'New Connection'}
              </h2>
              <p className="text-xs text-[var(--muted)]">
                {editingConnection ? 'Credentials left blank keep their stored values.' : 'Configure database connection settings'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setIsMinimized(true)}
              className="p-1.5 hover:bg-[var(--surface-hover)] text-[var(--muted)] hover:text-foreground rounded-[var(--radius-xs)] transition-colors"
              title="Minimize"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-[var(--surface-hover)] text-[var(--muted)] hover:text-foreground rounded-[var(--radius-xs)] transition-colors"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[var(--panel-2)] border-b border-[var(--border-soft)]">
          <div className="flex gap-1.5">
            {[
              { id: 'general', label: 'General', icon: Cpu },
              ...(form.type !== DatabaseType.REDIS ? [
                { id: 'pool', label: 'Pool & Timeout', icon: Clock },
                { id: 'ssh', label: 'SSH Tunnel', icon: Lock }
              ] : [])
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as 'general' | 'ssh' | 'pool')}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 text-xs rounded-[var(--radius-sm)] border transition-all",
                  activeTab === tab.id
                    ? "bg-[var(--surface-active)] text-[var(--text-h)] border-[var(--border-soft)] font-semibold shadow-sm"
                    : "border-transparent text-[var(--muted)] hover:bg-[var(--surface-hover)] hover:text-foreground"
                )}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
                {tab.id === 'ssh' && form.ssh && <span className="w-1.5 h-1.5 bg-[var(--accent)] rounded-full"></span>}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 scrollbar-thin">
          {isLoadingConnection ? (
            <div className="flex h-32 items-center justify-center text-xs uppercase tracking-wider text-[var(--muted)]">
              Loading connection data...
            </div>
          ) : activeTab === 'general' ? (
            <div className="space-y-5 animate-in slide-in-from-left-2 duration-200">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Display Name</label>
                  <input
                    className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Production Cluster"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Environment</label>
                  <select
                    className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all cursor-pointer"
                    value={form.environment}
                    onChange={(e) => setForm({ ...form, environment: e.target.value as Environment })}
                  >
                    {Object.values(Environment).map(env => (
                      <option key={env} value={env} className="bg-[var(--panel)] text-[var(--text-h)]">{env}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center space-x-2.5 p-3 rounded-[var(--radius-sm)] border border-[var(--border-soft)] bg-[var(--panel-2)]">
                <input
                  type="checkbox"
                  id="readonly-toggle"
                  checked={form.readOnly}
                  onChange={(e) => setForm({ ...form, readOnly: e.target.checked })}
                  className="w-4 h-4 accent-[var(--accent)] rounded cursor-pointer"
                />
                <label
                  htmlFor="readonly-toggle"
                  className="text-xs font-medium text-[var(--text-h)] cursor-pointer select-none"
                >
                  Read-Only Mode
                </label>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Database Engine</label>
                <div className="grid grid-cols-5 gap-2">
                  {[
                    { id: DatabaseType.MARIADB, label: 'MySQL' },
                    { id: DatabaseType.POSTGRES, label: 'Postgres' },
                    { id: DatabaseType.MONGODB, label: 'MongoDB' },
                    { id: DatabaseType.SQLSERVER, label: 'MSSQL' },
                    { id: DatabaseType.REDIS, label: 'Redis' }
                  ].map((engine) => (
                    <button
                      key={engine.id}
                      type="button"
                      onClick={() => {
                        const defaultPort =
                          engine.id === DatabaseType.POSTGRES ? 5432 :
                          engine.id === DatabaseType.MONGODB ? 27017 :
                          engine.id === DatabaseType.SQLSERVER ? 1433 :
                          engine.id === DatabaseType.REDIS ? 6379 : 3306
                        setForm({ ...form, type: engine.id as DatabaseType, port: defaultPort })
                      }}
                      className={cn(
                        "h-9 px-3 rounded-[var(--radius-sm)] border text-xs font-medium transition-all flex items-center justify-center font-display",
                        form.type === engine.id
                          ? "bg-[var(--surface-active)] text-[var(--accent)] border-[var(--accent)] font-semibold shadow-sm"
                          : "bg-[var(--panel)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)]"
                      )}
                    >
                      {engine.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-4">
                <div className="col-span-3 space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Host / URI</label>
                  <div className="relative">
                    <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted)]" />
                    <input
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] pl-9 pr-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                      value={form.host}
                      onChange={(e) => setForm({ ...form, host: e.target.value })}
                      placeholder="localhost"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Port</label>
                  <input
                    type="number"
                    className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                    value={form.port}
                    onChange={(e) => setForm({ ...form, port: parseInt(e.target.value) || 0 })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {form.type !== DatabaseType.REDIS && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Username</label>
                  <input
                    className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                    value={form.user}
                    onChange={(e) => setForm({ ...form, user: e.target.value })}
                    placeholder="root"
                  />
                </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Password {form.type === DatabaseType.REDIS ? '(optional)' : ''}</label>
                  <div className="relative">
                    <Shield className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted)]" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] pl-9 pr-9 text-xs text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder={editingConnection ? 'Leave blank to keep stored' : '••••••••'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">{form.type === DatabaseType.REDIS ? 'Database (0-15)' : 'Default Schema'}</label>
                <div className="relative">
                  <Server className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted)]" />
                  <input
                    className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] pl-9 pr-3 text-xs text-[var(--text-h)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all placeholder:text-[var(--muted-2)]"
                    value={form.database}
                    onChange={(e) => setForm({ ...form, database: e.target.value })}
                    placeholder={form.type === DatabaseType.REDIS ? '0' : 'database_name'}
                  />
                </div>
              </div>

              {form.type !== DatabaseType.REDIS && (
              <div className="flex items-center justify-between p-3.5 rounded-[var(--radius-sm)] bg-[var(--panel-2)] border border-[var(--border-soft)]">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--surface-active)] border border-[var(--border-soft)] flex items-center justify-center text-[var(--accent)]">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-foreground">SSL / TLS</h4>
                    <p className="text-[11px] text-[var(--muted)]">Encrypt database connection transport</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, ssl: form.ssl === 'true' ? 'false' : 'true' })}
                  className={cn(
                    "w-11 h-6 transition-all relative rounded-full p-0.5 border",
                    form.ssl === 'true' ? "bg-[var(--accent)] border-[var(--accent)]" : "bg-[var(--surface-active)] border-[var(--border-soft)]"
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full transition-all",
                    form.ssl === 'true' ? "translate-x-5 bg-white" : "translate-x-0.5 bg-[var(--muted)]"
                  )} />
                </button>
              </div>
              )}

              {form.type === DatabaseType.MONGODB && (
                <div className="p-4 rounded-[var(--radius-sm)] border border-[var(--border-soft)] bg-[var(--panel-2)] space-y-4 animate-in fade-in duration-200">
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)] flex items-center gap-2">
                    <Database className="w-3.5 h-3.5" />
                    MongoDB Advanced Options
                  </h4>

                  <div className="flex items-center justify-between p-3 rounded-[var(--radius-sm)] bg-[var(--panel)] border border-[var(--border-soft)]">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--surface-active)] border border-[var(--border-soft)] flex items-center justify-center text-[var(--accent)]">
                        <Lock className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold text-foreground">Authentication Required</h4>
                        <p className="text-[11px] text-[var(--muted)]">Requires username &amp; password credentials</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, authEnabled: !form.authEnabled, password: !form.authEnabled ? '' : form.password })}
                      className={cn(
                        "w-11 h-6 transition-all relative rounded-full p-0.5 border",
                        form.authEnabled ? "bg-[var(--accent)] border-[var(--accent)]" : "bg-[var(--surface-active)] border-[var(--border-soft)]"
                      )}
                    >
                      <div className={cn(
                        "w-4 h-4 rounded-full transition-all",
                        form.authEnabled ? "translate-x-5 bg-white" : "translate-x-0.5 bg-[var(--muted)]"
                      )} />
                    </button>
                  </div>

                  {!form.authEnabled && (
                    <div className="flex items-center gap-2 p-3 rounded-[var(--radius-sm)] bg-amber-500/10 border border-amber-500/30 text-amber-300 animate-in fade-in duration-200">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                      <p className="text-xs font-medium">
                        Username and password will not be stored for this connection.
                      </p>
                    </div>
                  )}

                  <div className={cn("space-y-4", !form.authEnabled && "opacity-40 pointer-events-none")}>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Auth Source</label>
                        <input
                          className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                          value={form.authSource}
                          onChange={(e) => setForm({ ...form, authSource: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Replica Set</label>
                        <input
                          className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                          value={form.replicaSet}
                          onChange={(e) => setForm({ ...form, replicaSet: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-[var(--radius-sm)] bg-[var(--panel)] border border-[var(--border-soft)]">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--surface-active)] border border-[var(--border-soft)] flex items-center justify-center text-[var(--accent)]">
                          <Globe className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold text-foreground">Direct Connection</h4>
                          <p className="text-[11px] text-[var(--muted)]">Force single node connection</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, directConnection: !form.directConnection })}
                        className={cn(
                          "w-11 h-6 transition-all relative rounded-full p-0.5 border",
                          form.directConnection ? "bg-[var(--accent)] border-[var(--accent)]" : "bg-[var(--surface-active)] border-[var(--border-soft)]"
                        )}
                      >
                        <div className={cn(
                          "w-4 h-4 rounded-full transition-all",
                          form.directConnection ? "translate-x-5 bg-white" : "translate-x-0.5 bg-[var(--muted)]"
                        )} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'pool' ? (
            <div className="space-y-5 animate-in slide-in-from-bottom-2 duration-200">
              <div className="p-4 rounded-[var(--radius-sm)] border border-[var(--border-soft)] bg-[var(--panel-2)] space-y-4">
                <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)] flex items-center gap-2">
                  <Server className="w-3.5 h-3.5" />
                  Connection Pool
                </h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Max Pool Size</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                      value={form.maxPoolSize ?? 2}
                      onChange={(e) => setForm({ ...form, maxPoolSize: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Acquire Timeout (s)</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                      value={form.acquireTimeout ?? 5}
                      onChange={(e) => setForm({ ...form, acquireTimeout: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-[var(--radius-sm)] border border-[var(--border-soft)] bg-[var(--panel-2)] space-y-4">
                <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)] flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5" />
                  Timeouts &amp; TTL
                </h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Idle Timeout (s)</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                      value={form.idleTimeout ?? 600}
                      onChange={(e) => setForm({ ...form, idleTimeout: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Max Lifetime (s)</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                      value={form.maxLifetime ?? 28800}
                      onChange={(e) => setForm({ ...form, maxLifetime: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Keep Alive (s)</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                      value={form.keepAlive ?? 0}
                      onChange={(e) => setForm({ ...form, keepAlive: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Metadata Cache TTL (s)</label>
                    <input
                      type="number"
                      min="0"
                      className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                      value={form.metadataCacheTtl ?? 300}
                      onChange={(e) => setForm({ ...form, metadataCacheTtl: parseInt(e.target.value) || 0 })}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5 animate-in slide-in-from-right-2 duration-200">
              <div className="flex items-center justify-between p-3.5 rounded-[var(--radius-sm)] bg-[var(--panel-2)] border border-[var(--border-soft)]">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--surface-active)] border border-[var(--border-soft)] flex items-center justify-center text-[var(--accent)]">
                    <Terminal className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-foreground">Enable SSH Tunnel</h4>
                    <p className="text-[11px] text-[var(--muted)]">Secure bastion host access</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleSsh(!form.ssh)}
                  className={cn(
                    "w-11 h-6 transition-all relative rounded-full p-0.5 border",
                    form.ssh ? "bg-[var(--accent)] border-[var(--accent)]" : "bg-[var(--surface-active)] border-[var(--border-soft)]"
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full transition-all",
                    form.ssh ? "translate-x-5 bg-white" : "translate-x-0.5 bg-[var(--muted)]"
                  )} />
                </button>
              </div>

              {form.ssh && (
                <div className="space-y-5 animate-in slide-in-from-bottom-2 duration-200">
                  <div className="grid grid-cols-4 gap-4">
                    <div className="col-span-3 space-y-1.5">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">SSH Host</label>
                      <input
                        className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                        value={form.ssh.host}
                        onChange={(e) => updateSsh({ host: e.target.value })}
                        placeholder="jump.example.com"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">SSH Port</label>
                      <input
                        type="number"
                        className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                        value={form.ssh.port}
                        onChange={(e) => updateSsh({ port: parseInt(e.target.value) || 22 })}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Authentication Method</label>
                    <div className="flex gap-2">
                      {[
                        { id: SshAuthType.PASSWORD, label: 'Password', icon: Lock },
                        { id: SshAuthType.KEY, label: 'Private Key', icon: Key }
                      ].map((auth) => (
                        <button
                          key={auth.id}
                          type="button"
                          onClick={() => updateSsh({ authType: auth.id })}
                          className={cn(
                            "flex-1 flex items-center justify-center gap-2 h-9 rounded-[var(--radius-sm)] border text-xs font-medium transition-all font-display",
                            form.ssh?.authType === auth.id
                              ? "bg-[var(--surface-active)] text-[var(--accent)] border-[var(--accent)] font-semibold shadow-sm"
                              : "bg-[var(--panel)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)]"
                          )}
                        >
                          <auth.icon className="w-3.5 h-3.5" />
                          {auth.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">SSH User</label>
                      <input
                        className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                        value={form.ssh.user}
                        onChange={(e) => updateSsh({ user: e.target.value })}
                      />
                    </div>
                    {form.ssh.authType === SshAuthType.PASSWORD ? (
                      <div className="space-y-1.5 animate-in fade-in duration-200">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">SSH Password</label>
                        <div className="relative">
                          <input
                            type={showSshPassword ? 'text' : 'password'}
                            className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] pl-3 pr-9 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                            value={form.ssh.password || ''}
                            onChange={(e) => updateSsh({ password: e.target.value })}
                            placeholder={editingConnection ? 'Leave blank to keep stored' : '••••••••'}
                          />
                          <button
                            type="button"
                            onClick={() => setShowSshPassword((prev) => !prev)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-foreground"
                          >
                            {showSshPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5 animate-in fade-in duration-200">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Passphrase (optional)</label>
                        <div className="relative">
                          <input
                            type={showSshPassphrase ? 'text' : 'password'}
                            className="w-full h-9 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] pl-3 pr-9 text-xs text-[var(--text-h)] font-mono focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 transition-all"
                            value={form.ssh.passphrase || ''}
                            onChange={(e) => updateSsh({ passphrase: e.target.value })}
                            placeholder={editingConnection ? 'Leave blank to keep stored' : '••••••••'}
                          />
                          <button
                            type="button"
                            onClick={() => setShowSshPassphrase((prev) => !prev)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-foreground"
                          >
                            {showSshPassphrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {form.ssh.authType === SshAuthType.KEY && (
                    <div className="space-y-2 animate-in slide-in-from-top-2 duration-200">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">Private Key</label>
                        <div className="flex items-center gap-1 bg-[var(--panel-2)] p-0.5 rounded-[var(--radius-xs)] border border-[var(--border-soft)]">
                          <button
                            type="button"
                            onClick={() => updateSsh({ keyPath: undefined })}
                            className={cn(
                              'px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] transition-colors',
                              !form.ssh.keyPath ? 'bg-[var(--surface-active)] text-[var(--text-h)]' : 'text-[var(--muted)] hover:text-foreground',
                            )}
                          >
                            Paste
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSsh({ privateKey: undefined })}
                            className={cn(
                              'px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] transition-colors',
                              form.ssh.keyPath ? 'bg-[var(--surface-active)] text-[var(--text-h)]' : 'text-[var(--muted)] hover:text-foreground',
                            )}
                          >
                            File Path
                          </button>
                        </div>
                      </div>
                      {!form.ssh.keyPath ? (
                        <textarea
                          className="w-full bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] p-3 text-xs font-mono text-[var(--text-h)] h-28 focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 resize-none leading-relaxed"
                          value={form.ssh.privateKey || ''}
                          onChange={(e) => updateSsh({ privateKey: e.target.value })}
                          placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                        />
                      ) : (
                        <div className="flex items-center gap-2 bg-[var(--panel)] border border-[var(--border)] rounded-[var(--radius-sm)] px-3 h-9">
                          <FolderOpen className="w-4 h-4 text-[var(--muted)] shrink-0" />
                          <input
                            type="text"
                            className="flex-1 bg-transparent text-xs font-mono text-[var(--text-h)] focus:outline-none placeholder:text-[var(--muted-2)]"
                            value={form.ssh.keyPath}
                            onChange={(e) => updateSsh({ keyPath: e.target.value })}
                            placeholder="/home/user/.ssh/id_ed25519"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 bg-[var(--panel-2)] border-t border-[var(--border-soft)] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              const payload = { ...form };
              if (editingConnection?.id) {
                (payload as CreateConnectionDto & { id?: string }).id = editingConnection.id;
              }
              if (payload.ssh) {
                const cleanedSsh = { ...payload.ssh } as Record<string, unknown>;
                delete cleanedSsh.authMethod;
                payload.ssh = cleanedSsh as unknown as SshConfig;
              }
              onTest(payload);
            }}
            disabled={isTesting}
            className="h-9 px-3.5 rounded-[var(--radius-sm)] border border-[var(--border-soft)] bg-[var(--panel)] text-xs font-medium text-[var(--muted)] hover:text-foreground transition-all flex items-center gap-2 disabled:opacity-50"
          >
            {isTesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Test Connection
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
              onClick={() => {
                const payload = { ...form, password: form.authEnabled === false ? '' : form.password };
                if (payload.ssh) {
                  const cleanedSsh = { ...payload.ssh } as Record<string, unknown>;
                  delete cleanedSsh.authMethod;
                  payload.ssh = cleanedSsh as unknown as SshConfig;
                }
                if (payload.authEnabled === false) {
                  payload.user = '';
                  payload.authSource = undefined;
                }
                if (!payload.authSource) payload.authSource = undefined;
                onSave(payload);
              }}
              disabled={isSaving}
              className="h-9 px-5 rounded-[var(--radius-sm)] font-semibold text-xs text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] shadow-[0_4px_14px_-2px_rgba(21,112,239,0.4)] hover:shadow-[0_6px_16px_-2px_rgba(21,112,239,0.5)] font-display transition-all flex items-center gap-2 disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingConnection ? 'Save Changes' : 'Create Connection'}
            </button>
          </div>
        </div>

        {testMessage && (
          <div className={cn(
            "mx-6 mb-4 p-3 rounded-[var(--radius-sm)] border flex items-center gap-2.5 animate-in slide-in-from-bottom-2 duration-200",
            testMessage.type === 'success'
              ? "bg-[var(--ok)]/10 border-[var(--ok)]/30 text-[var(--ok)]"
              : "bg-[var(--danger)]/10 border-[var(--danger)]/30 text-[var(--danger)]"
          )}>
            {testMessage.type === 'success' ? <Check className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            <p className="text-xs font-medium">{testMessage.text}</p>
          </div>
        )}
      </div>
    </div>
  )
}
