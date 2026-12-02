import { Outlet, useLocation } from 'react-router-dom'
import { AppHeader } from '@/components/layout/AppHeader'
import { useAppStore } from '@/store/useAppStore'
import { ConnectionsSidebar } from '@/components/connections/ConnectionsSidebar'
import { ConnectionErrorModal } from '@/components/connections/ConnectionErrorModal'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { connectionService } from '@/services/connection.service'
import type { Connection, CreateConnectionDto } from '@/types/database'
import { useState, useEffect, useCallback } from 'react'
import { ConnectionModal } from '@/components/connections/ConnectionModal'
import { GamificationModal } from '@/components/gamification/GamificationModal'
import { useGamificationStore } from '@/store/gamificationStore'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'react-hot-toast'
import { Environment } from '@/types/database'
import { AlertTriangle, CheckCircle, Loader2, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { openScriptTabForConnection } from '@/lib/connectionScript'
import { AssistantDrawer } from '@/components/assistant/AssistantDrawer'
import { HandoffToast } from '@/components/connections/HandoffToast'
import { useToketeoHandoff } from '@/hooks/useToketeoHandoff'
import type { ConnectionErrorModalState } from '@/types/layout'

export default function MainLayout() {
  const queryClient = useQueryClient()
  const { banner: handoffBanner, dismissBanner, openImportedConnection } = useToketeoHandoff()
  const { activeConnection, setActiveConnection, isSidebarOpen } = useAppStore()
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const explorerTabs = useAppStore((s) => s.explorerTabs)
  const activeExplorerTabId = useAppStore((s) => s.explorer.activeExplorerTabId)
  const setConnectedConnection = useAppStore((state) => state.setConnectedConnection)
  const removeConnectedConnection = useAppStore((state) => state.removeConnectedConnection)
  const setMiniToast = useAppStore((state) => state.setMiniToast)
  const setConnectionError = useAppStore((state) => state.setConnectionError)
  const location = useLocation()

  const { data: connections = [] } = useQuery({
    queryKey: ['connections'],
    queryFn: () => connectionService.getAll(),
  })

  const activeQueryTab = tabs.find((t) => t.id === activeTabId)
  const activeExplorerTab = activeExplorerTabId ? explorerTabs[activeExplorerTabId] : null
  const txConnectionId =
    location.pathname === '/query'
      ? activeQueryTab?.connectionId || activeConnection?.id
      : location.pathname === '/explorer'
        ? activeExplorerTab?.connectionId || activeConnection?.id
        : activeConnection?.id
  const txConnection = txConnectionId ? connections.find((c) => c.id === txConnectionId) : null
  const isProductionTx =
    !!txConnection && txConnection.environment?.toLowerCase() === Environment.PRODUCTION

  const checkStreak = useGamificationStore(state => state.checkStreak)

  useEffect(() => {
    checkStreak()
  }, [checkStreak])

  const [connectionErrorModal, setConnectionErrorModal] = useState<ConnectionErrorModalState | null>(null)

  useEffect(() => {
    const unlisten = listen<{ connection_id: string; error: string }>('connection:error', (event) => {
      const { connection_id, error } = event.payload
      setConnectionError(connection_id, error)
      const conn = connections.find((c) => c.id === connection_id)
      setConnectionErrorModal({
        connectionId: connection_id,
        connectionName: conn?.name || connection_id,
        error,
      })
    })
    return () => { unlisten.then((f) => f()) }
  }, [connections, setConnectionError])

  const handleReconnected = useCallback(() => {
    if (connectionErrorModal) {
      setConnectionError(connectionErrorModal.connectionId, null)
    }
    queryClient.invalidateQueries({ queryKey: ['connections'] })
  }, [connectionErrorModal, setConnectionError, queryClient])

  const handleDisconnect = async (id: string) => {
    try {
      await connectionService.disconnect(id)
      removeConnectedConnection(id)
      const { setActiveConnection, removeExplorerTabsForConnection } = useAppStore.getState()
      removeExplorerTabsForConnection(id)
      if (activeConnection?.id === id) {
        setActiveConnection(null)
      }
      queryClient.invalidateQueries({ queryKey: ['connections'] })
      setMiniToast(id, { type: 'success', text: 'Disconnected' })
    } catch (error) {
      console.error('Failed to disconnect:', error)
      setMiniToast(id, { type: 'error', text: 'Failed to disconnect' })
    }
  }

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isGamificationModalOpen, setIsGamificationModalOpen] = useState(false)
  const [editingConnection, setEditingConnection] = useState<Connection | null>(null)
  const [isTesting, setIsTesting] = useState(false)
  const [testMessage, setTestMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null)

  const [isTransacting, setIsTransacting] = useState(false)

  const handleCommit = async () => {
    if (!txConnectionId) return
    setIsTransacting(true)
    try {
      const rowsAffected = await connectionService.commit(txConnectionId)
      const msg = rowsAffected > 0
        ? `Transaction committed — ${rowsAffected} row(s) affected`
        : 'Transaction committed successfully'
      setMiniToast('tx', { type: 'success', text: msg })
      toast.success(msg)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Commit failed'
      setMiniToast('tx', { type: 'error', text: message })
      toast.error(`Commit failed: ${message}`)
    } finally {
      setIsTransacting(false)
    }
  }

  const handleRollback = async () => {
    if (!txConnectionId) return
    setIsTransacting(true)
    try {
      await connectionService.rollback(txConnectionId)
      setMiniToast('tx', { type: 'success', text: 'Transaction Rolled Back' })
      toast.success('Transaction rolled back successfully')
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Rollback failed'
      setMiniToast('tx', { type: 'error', text: message })
      toast.error(`Rollback failed: ${message}`)
    } finally {
      setIsTransacting(false)
    }
  }

  const { trackAction, addXP } = useGamificationStore();

  const saveMutation = useMutation({
    mutationFn: (payload: CreateConnectionDto) => {
      if (editingConnection?.id) {
        return connectionService.update(editingConnection.id, payload)
      }
      return connectionService.create(payload)
    },
    onSuccess: (_data, payload) => {
      if (!editingConnection?.id) {
        addXP(50);
        trackAction('CREATE_CONNECTION')
      } else {
        const editedId = editingConnection.id
        const { activeConnection: currentActive, connectedConnectionIds: currentConnected } = useAppStore.getState()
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
      setIsModalOpen(false)
      setEditingConnection(null)
      setTestMessage(null)
    },
  })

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

  const handleConnect = async (conn: Connection) => {
    try {
      await connectionService.connect(conn)
      setActiveConnection({
        ...conn,
        database: conn.defaultDatabase || conn.database
      })
      setConnectedConnection(conn.id)
      openScriptTabForConnection(conn.id, conn.defaultDatabase || conn.database)
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Failed to connect to database'
      console.error('Failed to connect to database:', error)

      setConnectionError(conn.id, message)
      setConnectionErrorModal({
        connectionId: conn.id,
        connectionName: conn.name,
        error: message,
      })
      toast.error(message)
    }
  }

  const handleEdit = (conn: Connection) => {
    setEditingConnection(conn)
    setIsModalOpen(true)
  }

  return (
    <div className="flex flex-col h-screen w-full bg-[var(--bg)] text-foreground overflow-hidden">
      <AppHeader
        onOpenGamification={() => setIsGamificationModalOpen(true)}
      />

      <div className="flex flex-1 overflow-hidden bg-[var(--bg-soft)]">
        {isSidebarOpen && (
          <ConnectionsSidebar
            connections={connections}
            activeConnection={activeConnection}
            onConnect={handleConnect}
            onEdit={handleEdit}
            onNew={() => { setEditingConnection(null); setIsModalOpen(true); }}
            onDisconnect={handleDisconnect}
          />
        )}
        <main className="flex-1 overflow-auto p-3">
          <div className="h-full min-w-0 overflow-y-auto rounded-[var(--radius)] bg-[var(--panel)] border border-[var(--border-soft)] shadow-sm">
            <Outlet />
          </div>
        </main>
      </div>

      {isProductionTx && txConnection && (
        <div className="h-10 border-t border-[var(--border-soft)] bg-[var(--bg-chrome)] flex items-center justify-between px-3 shrink-0">
          <div className="flex items-center gap-1.5 px-2 py-1 bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] rounded-md">
            <AlertTriangle className="w-3 h-3 text-[var(--danger)]" />
            <span className="text-[var(--ch-text-9)] font-bold uppercase tracking-wider text-[var(--danger)]">Production</span>
            <span className="text-[var(--ch-text-10)] text-[var(--muted)] font-semibold max-w-[200px] truncate">
              {txConnection.name}
            </span>
          </div>
          <div className="flex items-center gap-0.5 bg-[var(--bg)] border border-[var(--border-soft)] rounded-md p-0.5">
            <button
              onClick={handleRollback}
              disabled={isTransacting}
              className="flex items-center gap-1 px-2 py-1 text-[var(--ch-text-9)] font-bold uppercase tracking-wider text-[var(--danger)] hover:bg-[var(--surface-active)] rounded transition-all duration-150 disabled:opacity-50"
              title="Rollback Transaction"
            >
              <RotateCcw className={cn("w-3 h-3", isTransacting && "animate-spin")} />
              Rollback
            </button>
            <div className="w-px h-3 bg-[var(--border-soft)]" />
            <button
              onClick={handleCommit}
              disabled={isTransacting}
              className="flex items-center gap-1 px-2 py-1 text-[var(--ch-text-9)] font-bold uppercase tracking-wider text-[var(--ok)] hover:bg-[var(--surface-active)] rounded transition-all duration-150 disabled:opacity-50"
              title="Commit Transaction"
            >
              {isTransacting ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
              {isTransacting ? 'Committing...' : 'Commit'}
            </button>
          </div>
        </div>
      )}

      <ConnectionModal
        key={editingConnection?.id || 'new'}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setEditingConnection(null)
          setTestMessage(null)
        }}
        onSave={saveMutation.mutate}
        onTest={handleTest}
        editingConnection={editingConnection}
        isSaving={saveMutation.isPending}
        isTesting={isTesting}
        testMessage={testMessage}
      />

      <GamificationModal
        isOpen={isGamificationModalOpen}
        onClose={() => setIsGamificationModalOpen(false)}
      />

      {connectionErrorModal && (
        <ConnectionErrorModal
          connectionId={connectionErrorModal.connectionId}
          connectionName={connectionErrorModal.connectionName}
          error={connectionErrorModal.error}
          onClose={() => setConnectionErrorModal(null)}
          onReconnected={handleReconnected}
        />
      )}

      <HandoffToast
        banner={handoffBanner}
        onOpen={(id) => {
          void openImportedConnection(id)
        }}
        onDismiss={dismissBanner}
      />

      <AssistantDrawer />
    </div>
  )
}
