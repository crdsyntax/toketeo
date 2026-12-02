import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Download, UploadCloud, Sparkles, Search, X, Loader2, Server, LayoutGrid, List } from 'lucide-react'
import { connectionService } from '@/services/connection.service'
import type { Connection, CreateConnectionDto } from '@/types/database'
import { DatabaseType } from '@/types/database'
import { useState, useMemo } from 'react'
import { useAppStore } from '@/store/useAppStore'
import { ConnectionCard } from '@/components/connections/ConnectionCard'
import { ConnectionModal } from '@/components/connections/ConnectionModal'
import { ConnectionWizard } from '@/components/connections/ConnectionWizard'
import { cn } from '@/lib/utils'
import { getEngineConfig, ENGINE_ORDER } from '@/lib/engine-icons'

export default function Connections() {
  const queryClient = useQueryClient()
  const setActiveConnection = useAppStore((state) => state.setActiveConnection)
  const activeConnection = useAppStore((state) => state.activeConnection)
  const connectedConnectionIds = useAppStore((state) => state.connectedConnectionIds)
  const setMiniToast = useAppStore((state) => state.setMiniToast)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [showWizard, setShowWizard] = useState(false)
  const [editingConnection, setEditingConnection] = useState<Connection | null>(null)
  const [isTesting, setIsTesting] = useState(false)
  const [connectingId, setConnectingId] = useState<string | null>(null)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null)
  const [testMessage, setTestMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null)
  const [activeEngineFilter, setActiveEngineFilter] = useState<DatabaseType | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    return (localStorage.getItem('connections_view_mode') as 'grid' | 'list') || 'grid'
  })

  const handleSetViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode)
    localStorage.setItem('connections_view_mode', mode)
  }

  const { data: connections, isLoading } = useQuery({
    queryKey: ['connections'],
    queryFn: () => connectionService.getAll(),
  })

  const filteredConnections = useMemo(() => {
    if (!connections) return []
    let list = connections
    if (activeEngineFilter !== 'all') {
      list = list.filter((conn) => conn.type === activeEngineFilter)
    }
    const q = searchQuery.trim().toLowerCase()
    if (q) {
      list = list.filter((c) =>
        c.name.toLowerCase().includes(q) ||
        c.host.toLowerCase().includes(q) ||
        (c.database && c.database.toLowerCase().includes(q)) ||
        (c.defaultDatabase && c.defaultDatabase.toLowerCase().includes(q)) ||
        c.type.toLowerCase().includes(q)
      )
    }
    return list
  }, [connections, activeEngineFilter, searchQuery])

  const engineCounts = useMemo(() => {
    if (!connections) return {} as Record<DatabaseType, number>
    const counts: Record<DatabaseType, number> = {
      [DatabaseType.POSTGRES]: 0,
      [DatabaseType.MARIADB]: 0,
      [DatabaseType.MYSQL]: 0,
      [DatabaseType.MONGODB]: 0,
      [DatabaseType.SQLSERVER]: 0,
      [DatabaseType.SQLITE]: 0,
      [DatabaseType.REDIS]: 0,
    }
    connections.forEach((conn) => {
      if (counts[conn.type] !== undefined) {
        counts[conn.type]++
      }
    })
    return counts
  }, [connections])

  const saveMutation = useMutation({
    mutationFn: (payload: CreateConnectionDto) => {
      if (editingConnection?.id) {
        return connectionService.update(editingConnection.id, payload)
      }
      return connectionService.create(payload)
    },
    onSuccess: (_data, payload) => {
      if (editingConnection?.id) {
        const editedId = editingConnection.id
        const { activeConnection: currentActive, connectedConnectionIds: currentConnected, removeConnectedConnection } = useAppStore.getState()
        if (currentConnected.includes(editedId)) {
          removeConnectedConnection(editedId)
        }
        if (currentActive?.id === editedId) {
          setActiveConnection({
            ...currentActive,
            ...payload,
            id: editedId,
            database: payload.database || currentActive.database,
          })
        }
      }
      queryClient.invalidateQueries({ queryKey: ['connections'] })
      handleCloseModal()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => connectionService.delete(id),
    onSuccess: (_data, id) => {
      const { setActiveConnection, removeExplorerTabsForConnection, removeConnectedConnection } = useAppStore.getState()
      removeExplorerTabsForConnection(id)
      removeConnectedConnection(id)
      if (useAppStore.getState().activeConnection?.id === id) {
        setActiveConnection(null)
      }
      queryClient.invalidateQueries({ queryKey: ['connections'] })
    },
  })

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingConnection(null)
    setTestMessage(null)
  }

  const handleSave = (payload: CreateConnectionDto) => {
    saveMutation.mutate(payload)
  }

  const handleTest = (payload: CreateConnectionDto) => {
    setIsTesting(true)
    setTestMessage(null)
    connectionService.test(payload).then(() => {
      setTestMessage({ type: 'success', text: 'Connection established successfully' })
    }).catch((err: Error) => {
      setTestMessage({ type: 'error', text: err.message || 'Operation failed' })
    }).finally(() => {
      setIsTesting(false)
    })
  }

  const handleTestCard = (conn: Connection) => {
    setTestingId(conn.id)
    connectionService.test(conn).then(() => {
      setMiniToast(conn.id, { type: 'success', text: 'Connection established successfully' })
    }).catch((err: Error) => {
      setMiniToast(conn.id, { type: 'error', text: err.message || 'Operation failed' })
    }).finally(() => {
      setTestingId(null)
    })
  }

  const handleConnect = async (conn: Connection) => {
    const setConnectedConnection = useAppStore.getState().setConnectedConnection
    setConnectingId(conn.id)
    try {
      await connectionService.connect(conn)
      setActiveConnection({
        ...conn,
        database: conn.defaultDatabase || conn.database
      })
      setConnectedConnection(conn.id)
    } catch (error: unknown) {
      console.error('Failed to connect to database:', error)
      setToastMessage({ type: 'error', text: (error as Error)?.message || 'Failed to connect' })
    } finally {
      setConnectingId(null)
    }
  }

  const handleEdit = (conn: Connection) => {
    setEditingConnection(conn)
    setIsModalOpen(true)
  }

  const handleDisconnect = async (id: string) => {
    try {
      const { removeConnectedConnection, removeExplorerTabsForConnection } = useAppStore.getState()
      await connectionService.disconnect(id)
      removeConnectedConnection(id)
      removeExplorerTabsForConnection(id)
      if (activeConnection?.id === id) setActiveConnection(null)
      queryClient.invalidateQueries({ queryKey: ['connections'] })
      setMiniToast(id, { type: 'success', text: 'Disconnected' })
    } catch (error: unknown) {
      console.error('Failed to disconnect:', error)
      setMiniToast(id, { type: 'error', text: 'Failed to disconnect' })
    }
  }

  const handleExport = async (conn: Connection) => {
    setToastMessage(null)
    setIsExporting(true)

    try {
      const exportedPath = await connectionService.exportConnection(conn.id, conn.name)
      if (!exportedPath) {
        return
      }
      setToastMessage({ type: 'success', text: `Connection exported to ${exportedPath}` })
    } catch (error: unknown) {
      console.error('Failed to export connection:', error)
      setToastMessage({ type: 'error', text: 'Failed to export connection' })
    } finally {
      setIsExporting(false)
    }
  }

  const handleExportAll = async () => {
    setToastMessage(null)
    setIsExporting(true)

    try {
      const exportedPath = await connectionService.exportAll()
      if (!exportedPath) {
        return
      }
      setToastMessage({ type: 'success', text: `All connections exported to ${exportedPath}` })
    } catch (error: unknown) {
      console.error('Failed to export connections:', error)
      setToastMessage({ type: 'error', text: 'Failed to export all connections' })
    } finally {
      setIsExporting(false)
    }
  }

  const handleImport = async () => {
    setToastMessage(null)
    setIsImporting(true)

    try {
      const savedIds = await connectionService.importConnections()
      queryClient.invalidateQueries({ queryKey: ['connections'] })
      setToastMessage({ type: 'success', text: `Imported ${savedIds.length} connection(s)` })
    } catch (error: unknown) {
      console.error('Failed to import connections:', error)
      setToastMessage({ type: 'error', text: 'Failed to import connections' })
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <div className="space-y-6 sm:space-y-8 max-w-6xl mx-auto py-5 sm:py-6 px-4 sm:px-6 overflow-x-clip min-w-0">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-[var(--border-soft)] pb-5 sm:pb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Connections</h1>
          <p className="text-xs text-[var(--muted)] mt-1">Manage database access configurations and active credentials</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleImport}
            disabled={isImporting}
            className="h-9 flex items-center gap-2 bg-[var(--panel)] border border-[var(--border-soft)] text-foreground px-3.5 rounded-[var(--radius-sm)] text-xs font-medium disabled:opacity-50 hover:bg-[var(--surface-hover)] transition-colors"
          >
            <UploadCloud className="w-4 h-4 text-[var(--muted)]" />
            <span className="hidden sm:inline">Import JSON</span>
            <span className="sm:hidden">Import</span>
          </button>
          <button
            onClick={handleExportAll}
            disabled={isExporting}
            className="h-9 flex items-center gap-2 bg-[var(--panel)] border border-[var(--border-soft)] text-foreground px-3.5 rounded-[var(--radius-sm)] text-xs font-medium disabled:opacity-50 hover:bg-[var(--surface-hover)] transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--muted)]" />
            <span className="hidden sm:inline">Export All</span>
            <span className="sm:hidden">Export</span>
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="h-9 flex items-center gap-2 font-semibold text-xs text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] px-4 rounded-[var(--radius-sm)] shadow-xs hover:shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New Connection</span>
            <span className="sm:hidden">New</span>
          </button>
          <button
            onClick={() => setShowWizard(true)}
            className="h-9 flex items-center gap-2 bg-[var(--panel)] text-foreground px-3.5 rounded-[var(--radius-sm)] text-xs font-medium border border-[var(--border-soft)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            Wizard
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className={`rounded-[var(--radius-sm)] border px-4 py-2.5 text-xs font-medium break-words ${toastMessage.type === 'success' ? 'bg-[var(--ok)]/10 border-[var(--ok)]/30 text-[var(--ok)]' : 'bg-[var(--danger)]/10 border-[var(--danger)]/30 text-[var(--danger)]'}`}>
          {toastMessage.text}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Engine Filter Pills */}
        <div className="flex items-center gap-1 flex-wrap p-1 rounded-[var(--radius-sm)] bg-[var(--panel-2)] border border-[var(--border-soft)]">
          <button
            onClick={() => setActiveEngineFilter('all')}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-xs)] text-xs font-medium transition-all whitespace-nowrap',
              activeEngineFilter === 'all'
                ? 'bg-[var(--panel)] text-[var(--text-h)] font-semibold border border-[var(--border)] shadow-xs'
                : 'border border-transparent text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--panel)]/60'
            )}
          >
            All
            {connections && (
              <span className={cn(
                'text-[10px] font-mono px-1.5 py-0.2 rounded-full font-medium',
                activeEngineFilter === 'all'
                  ? 'bg-[var(--surface-2)] text-[var(--text-h)]'
                  : 'bg-[var(--surface-2)]/60 text-[var(--muted-2)]'
              )}>
                {connections.length}
              </span>
            )}
          </button>
          {ENGINE_ORDER.map((engineType) => {
            const count = engineCounts[engineType]
            if (count === 0) return null
            const config = getEngineConfig(engineType)
            const EngineIcon = config.icon
            const isSelected = activeEngineFilter === engineType

            return (
              <button
                key={engineType}
                onClick={() => setActiveEngineFilter(engineType)}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-xs)] text-xs font-medium transition-all whitespace-nowrap',
                  isSelected
                    ? 'bg-[var(--panel)] text-[var(--text-h)] font-semibold border border-[var(--border)] shadow-xs'
                    : 'border border-transparent text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--panel)]/60'
                )}
              >
                <EngineIcon className={cn('w-3.5 h-3.5', isSelected ? config.textClass : 'opacity-70')} />
                {config.label}
                <span className={cn(
                  'text-[10px] font-mono px-1.5 py-0.2 rounded-full font-medium',
                  isSelected
                    ? 'bg-[var(--surface-2)] text-[var(--text-h)]'
                    : 'bg-[var(--surface-2)]/60 text-[var(--muted-2)]'
                )}>
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Toolbar Right: Search & View Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="relative flex items-center min-w-[180px] sm:w-60">
            <Search className="w-3.5 h-3.5 text-[var(--muted-2)] absolute left-3 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search connections…"
              spellCheck={false}
              className="h-8 pl-8 pr-7 w-full text-xs bg-[var(--panel)] border border-[var(--border-soft)] rounded-[var(--radius-sm)] text-[var(--text-h)] placeholder:text-[var(--muted-2)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]/30 transition-all font-sans"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 p-0.5 text-[var(--muted-2)] hover:text-[var(--text-h)]"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-[var(--radius-xs)] border border-[var(--border-soft)] bg-[var(--surface-2)] shrink-0">
            <button
              type="button"
              onClick={() => handleSetViewMode('grid')}
              title="Grid view"
              aria-label="Grid view"
              className={cn(
                'p-1.5 rounded-[var(--radius-xs)] transition-all',
                viewMode === 'grid'
                  ? 'bg-[var(--panel)] text-[var(--text-h)] shadow-xs'
                  : 'text-[var(--muted-2)] hover:text-[var(--text-h)]'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleSetViewMode('list')}
              title="List view"
              aria-label="List view"
              className={cn(
                'p-1.5 rounded-[var(--radius-xs)] transition-all',
                viewMode === 'list'
                  ? 'bg-[var(--panel)] text-[var(--text-h)] shadow-xs'
                  : 'text-[var(--muted-2)] hover:text-[var(--text-h)]'
              )}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {connectingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="relative z-10 flex items-center gap-3 rounded-[var(--radius)] bg-[var(--panel)] border border-[var(--border)] px-6 py-4 shadow-2xl">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
            <div className="text-xs font-semibold text-[var(--text-h)]">Connecting to database...</div>
          </div>
        </div>
      )}

      {isLoading ? (
        viewMode === 'grid' ? (
          <div className="grid gap-3.5 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-32 bg-[var(--surface-2)]/40 animate-pulse rounded-[var(--radius-sm)] border border-[var(--border-soft)] w-full min-w-0" />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-10 bg-[var(--surface-2)]/40 animate-pulse rounded-[var(--radius-sm)] border border-[var(--border-soft)] w-full min-w-0" />
            ))}
          </div>
        )
      ) : filteredConnections.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center rounded-[var(--radius-sm)] border border-dashed border-[var(--border)] bg-[var(--panel-2)]/30">
          <Server className="w-10 h-10 text-[var(--muted-2)]/40 mb-3" />
          <h3 className="font-semibold text-sm text-[var(--text-h)]">No connections found</h3>
          <p className="text-xs text-[var(--muted-2)] mt-1 max-w-sm">
            {searchQuery ? `No database connections matching "${searchQuery}".` : 'No database connections match the selected engine filter.'}
          </p>
        </div>
      ) : (
        <div className={cn(
          'min-w-0',
          viewMode === 'grid'
            ? 'grid gap-3.5 sm:gap-4 md:grid-cols-2 lg:grid-cols-3'
            : 'flex flex-col gap-1.5'
        )}>
          {filteredConnections.map((conn) => (
            <ConnectionCard
              key={conn.id}
              connection={conn}
              viewMode={viewMode}
              onEdit={handleEdit}
              onDelete={(id) => deleteMutation.mutate(id)}
              onConnect={handleConnect}
              onTest={handleTestCard}
              onDisconnect={handleDisconnect}
              onExport={handleExport}
              isConnecting={connectingId === conn.id}
              isTesting={testingId === conn.id}
              isActive={connectedConnectionIds.includes(conn.id)}
            />
          ))}
        </div>
      )}

      <ConnectionModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onSave={handleSave}
        onTest={handleTest}
        editingConnection={editingConnection}
        isSaving={saveMutation.isPending}
        isTesting={isTesting}
        testMessage={testMessage}
      />
      {showWizard && <ConnectionWizard onClose={() => setShowWizard(false)} onSave={handleSave} />}
    </div>
  )
}
