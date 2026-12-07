import { Plus, Edit2, ChevronDown, Server, Loader2, AlertTriangle, Search, X, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Connection, DumpObjects, DumpSelection } from '@/types/database'
import { DatabaseType, DatabaseObjectType, ExplorerTab, ExecutionStatus, Environment } from '@/types/database'
import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { schemaService } from '@/services/schema.service'
import { connectionService } from '@/services/connection.service'
import { useAppStore } from '@/store/useAppStore'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDiagramStore } from '@/diagram/store'
import { DatabaseItem } from './DatabaseItem'
import { SchemaItem } from './SchemaItem'
import { DumpRestoreModal } from './DumpRestoreModal'
import { PromptModal } from './PromptModal'
import { ConnectionContextMenu } from './ConnectionContextMenu'
import { SchemaContextMenu } from './SchemaContextMenu'
import { CreateSchemaModal } from './CreateSchemaModal'
import { DatabaseCredentialsModal } from './DatabaseCredentialsModal'
import { SchemaListError } from './SchemaListError'
import { Button } from '@/components/ui/Button'
import { getEngineConfig, ENGINE_ORDER } from '@/lib/engine-icons'
import { openScriptTabForConnection } from '@/lib/connectionScript'
import toast from 'react-hot-toast'

interface ConnectionsSidebarProps {
  connections: Connection[]
  activeConnection: Connection | null
  onConnect: (conn: Connection) => Promise<void> | void
  onEdit: (conn: Connection) => void
  onNew: () => void
  onDisconnect?: (id: string) => void
}

function EnvChip({ env }: { env?: Environment | string }) {
  if (!env) return null
  const isPrd = env === Environment.PRODUCTION || env === 'production'
  const isStg = env === Environment.STAGING || env === 'staging'
  const isDev = env === Environment.DEVELOPMENT || env === 'development'
  const label = isPrd ? 'PRD' : isStg ? 'STG' : isDev ? 'DEV' : env.slice(0, 3).toUpperCase()
  return (
    <span className={cn(
      'text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-[var(--radius-xs)] border shrink-0 uppercase tracking-wide',
      isPrd && 'text-[var(--danger)] bg-[var(--danger)]/10 border-[var(--danger)]/30',
      isStg && 'text-[var(--warn)] bg-[var(--warn)]/10 border-[var(--warn)]/30',
      isDev && 'text-[var(--accent)] bg-[var(--accent)]/10 border-[var(--accent)]/30',
      !isPrd && !isStg && !isDev && 'text-[var(--muted-2)] bg-[var(--surface-2)] border-[var(--border-soft)]',
    )}>
      {label}
    </span>
  )
}

function pseudoPing(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return 4 + (h % 12)
}

function PostgresContent({ conn, activeConnection, activeDatabaseName, onSelect, onSelectSchema, onSelectDatabase, onSelectRedisNamespace, onToggleDefault, onSchemaContextMenu, onLoaded, onConnect }: { conn: Connection, activeConnection: Connection | null, activeDatabaseName?: string | null, onSelect: (c: Connection, s: string) => void, onSelectSchema?: (c: Connection, dbName: string, s: string) => void, onSelectDatabase?: (c: Connection, dbName: string) => void, onSelectRedisNamespace?: (c: Connection, dbName: string, namespace: string) => void, onToggleDefault?: (c: Connection, s: string) => void, onSchemaContextMenu: (e: React.MouseEvent, conn: Connection, schema: string) => void, onLoaded?: () => void, onConnect?: (conn: Connection) => void | Promise<void> }) {
  const [isReconnecting, setIsReconnecting] = useState(false)
  const { data: databases = [], isFetched, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['databases', conn.id],
    queryFn: () => schemaService.getDatabases(conn.id),
    staleTime: 0,
  })
  useEffect(() => { if (isFetched) onLoaded?.() }, [isFetched, onLoaded])

  const handleRetry = async () => {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.toLowerCase().includes('not found') && onConnect) {
      setIsReconnecting(true)
      try {
        await onConnect(conn)
      } catch {
        // refetch will update error state
      } finally {
        setIsReconnecting(false)
      }
    }
    refetch()
  }

  if (isError) {
    return (
      <SchemaListError
        title="Cannot list databases"
        error={error}
        isRetrying={isFetching || isReconnecting}
        onRetry={handleRetry}
      />
    )
  }
  return (
    <>
      {databases.map((db) => (
        <DatabaseItem key={db} conn={conn} dbName={db} activeConnection={activeConnection} activeDatabaseName={activeDatabaseName} onSelect={onSelect} onSelectSchema={onSelectSchema} onSelectDatabase={onSelectDatabase} onSelectRedisNamespace={onSelectRedisNamespace} onToggleDefault={onToggleDefault} onSchemaContextMenu={onSchemaContextMenu} />
      ))}
    </>
  )
}

export function SchemaContent({ conn, activeConnection, onSelect, onToggleDefault, onSchemaContextMenu, onLoaded, onOpenCredentials, onConnect }: { conn: Connection, activeConnection: Connection | null, onSelect: (c: Connection, s: string) => void, onToggleDefault?: (c: Connection, s: string) => void, onSchemaContextMenu: (e: React.MouseEvent, conn: Connection, schema: string) => void, onLoaded?: () => void, onOpenCredentials?: (conn: Connection, database: string) => void, onConnect?: (conn: Connection) => void | Promise<void> }) {
  const [isReconnecting, setIsReconnecting] = useState(false)
  const { data: schemas = [], isFetched, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['schemas', conn.id],
    queryFn: () => schemaService.getSchemas(conn.id),
    staleTime: 0,
  })
  useEffect(() => { if (isFetched) onLoaded?.() }, [isFetched, onLoaded])

  const handleRetry = async () => {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.toLowerCase().includes('not found') && onConnect) {
      setIsReconnecting(true)
      try {
        await onConnect(conn)
      } catch {
        // refetch will update error state
      } finally {
        setIsReconnecting(false)
      }
    }
    refetch()
  }

  const database = conn.database || conn.defaultDatabase
  if (isError) {
    return (
      <SchemaListError
        title="Cannot list databases"
        error={error}
        isRetrying={isFetching || isReconnecting}
        onRetry={handleRetry}
        onCredentials={
          conn.type === DatabaseType.MONGODB && database && onOpenCredentials
            ? () => onOpenCredentials(conn, database)
            : undefined
        }
      />
    )
  }
  return (
    <>
      {schemas.map((s) => (
        <SchemaItem key={s} conn={conn} schema={s} isSelected={activeConnection?.id === conn.id && activeConnection?.database === s} isDefault={conn.defaultDatabase === s} onSelect={onSelect} onToggleDefault={onToggleDefault} onContextMenu={onSchemaContextMenu} />
      ))}
    </>
  )
}

export function ConnectionsSidebar({ connections, activeConnection, onConnect, onEdit, onNew, onDisconnect }: ConnectionsSidebarProps) {
  const [expandedConnId, setExpandedConnId] = useState<string | null>(null)
  const [loadingConnId, setLoadingConnId] = useState<string | null>(null)
  const [, setSelectedConnId] = useState<string | null>(null)
  const [connectingId, setConnectingId] = useState<string | null>(null)
  const connectingRef = useRef<Set<string>>(new Set())
  const [contextMenu, setContextMenu] = useState<{ visible: boolean, x: number, y: number, connId?: string }>({ visible: false, x: 0, y: 0 })
  const contextMenuRef = useRef<HTMLDivElement>(null)
  const [schemaMenu, setSchemaMenu] = useState<{
    x: number
    y: number
    conn: Connection
    schema: string
  } | null>(null)
  const schemaMenuRef = useRef<HTMLDivElement>(null)
  const [tableSelection, setTableSelection] = useState<{
    mode: 'dump' | 'restore'
    conn: Connection
    schema: string
    objects: DumpObjects
    filePath?: string
  } | null>(null)
  const [promptModal, setPromptModal] = useState<{
    title: string
    message?: string
    confirmLabel?: string
    destructive?: boolean
    inputPlaceholder?: string
    requireInput?: boolean
    onConfirm: (value: string) => void
  } | null>(null)
  const [showCreateSchema, setShowCreateSchema] = useState<{ conn: Connection; schema: string } | null>(null)
  const [credentialsTarget, setCredentialsTarget] = useState<{ conn: Connection; database: string } | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<Record<DatabaseType, boolean>>({
    [DatabaseType.POSTGRES]: false,
    [DatabaseType.MARIADB]: false,
    [DatabaseType.MYSQL]: false,
    [DatabaseType.MONGODB]: false,
    [DatabaseType.SQLSERVER]: false,
    [DatabaseType.SQLITE]: false,
    [DatabaseType.REDIS]: false,
  })
  const queryClient = useQueryClient()
  const { setActiveConnectionDatabase, addTab, addExplorerTab, updateExplorerTab, setExplorerState } = useAppStore()
  const connectedConnectionIds = useAppStore((state) => state.connectedConnectionIds)
  const setActiveConnection = useAppStore((state) => state.setActiveConnection)
  const connectionErrors = useAppStore((state) => state.connectionErrors)
  const navigate = useNavigate()
  const location = useLocation()
  const [activeDatabaseName, setActiveDatabaseName] = useState<string | null>(null)
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem('sidebarWidth')
    return saved ? parseInt(saved, 10) : 240
  })
  const prevExpandedWidth = useRef(sidebarWidth >= 180 ? sidebarWidth : 240)
  const isCompact = sidebarWidth < 170
  const isResizing = useRef(false)
  const [isResizingActive, setIsResizingActive] = useState(false)

  const toggleCompact = () => {
    if (isCompact) {
      const target = prevExpandedWidth.current >= 180 ? prevExpandedWidth.current : 240
      setSidebarWidth(target)
      localStorage.setItem('sidebarWidth', String(target))
    } else {
      prevExpandedWidth.current = sidebarWidth >= 180 ? sidebarWidth : 240
      setSidebarWidth(56)
      localStorage.setItem('sidebarWidth', '56')
    }
  }

  const [searchQuery, setSearchQuery] = useState('')

  const filteredConnections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return connections
    return connections.filter((c) =>
      c.name.toLowerCase().includes(q) ||
      c.host.toLowerCase().includes(q) ||
      (c.database && c.database.toLowerCase().includes(q)) ||
      c.type.toLowerCase().includes(q)
    )
  }, [connections, searchQuery])

  const groupedConnections = useMemo(() => {
    const groups: Record<DatabaseType, Connection[]> = {
      [DatabaseType.POSTGRES]: [],
      [DatabaseType.MARIADB]: [],
      [DatabaseType.MYSQL]: [],
      [DatabaseType.MONGODB]: [],
      [DatabaseType.SQLSERVER]: [],
      [DatabaseType.SQLITE]: [],
      [DatabaseType.REDIS]: [],
    }
    filteredConnections.forEach((conn) => {
      if (groups[conn.type]) {
        groups[conn.type].push(conn)
      }
    })
    return groups
  }, [filteredConnections])

  const toggleGroup = (type: DatabaseType) => {
    setExpandedGroups((prev) => ({ ...prev, [type]: !prev[type] }))
  }

  const handleDumpClick = async (conn: Connection, schema: string) => {
    setSchemaMenu(null)
    try {
      const objects = await schemaService.getDumpObjects(conn.id, schema)
      setTableSelection({ mode: 'dump', conn, schema, objects })
    } catch (e) {
      toast.error(`Failed to fetch objects: ${e instanceof Error ? e.message : 'Unknown error'}`)
    }
  }

  const handleCredentialsClick = (conn: Connection, database: string) => {
    setSchemaMenu(null)
    setCredentialsTarget({ conn, database })
  }

  const handleRestoreClick = async (conn: Connection, schema: string) => {
    setSchemaMenu(null)
    try {
      const result = await schemaService.pickAndParseDumpFile()
      if (result) {
        setTableSelection({
          mode: 'restore',
          conn,
          schema,
          filePath: result.filePath,
          objects: { tables: result.tables, views: [], triggers: [], procedures: [], functions: [] },
        })
      }
    } catch (e) {
      toast.error(`Failed to pick dump file: ${e instanceof Error ? e.message : 'Unknown error'}`)
    }
  }

  const handleDumpStart = async (selection: DumpSelection) => {
    if (!tableSelection) return
    try {
      const result = await schemaService.dumpSchema(tableSelection.conn.id, tableSelection.schema, selection)
      if (result) {
        return { filePath: result.filePath, integrity: result.integrity }
      }
    } catch (e) {
      toast.error(`Dump failed: ${e instanceof Error ? e.message : 'Unknown error'}`)
      setTableSelection(null)
    }
  }

  const handleRestoreStart = async (selection: DumpSelection) => {
    if (!tableSelection || !tableSelection.filePath) return
    const selectedTables = selection.tables
    if (selectedTables.length === 0) return
    try {
      const report = await schemaService.restoreSchemaSelected(tableSelection.conn.id, tableSelection.schema, tableSelection.filePath, selectedTables)
      if (report.failed === 0) {
        toast.success(`Schema "${tableSelection.schema}" restored successfully (${report.succeeded} executed, ${report.skipped} skipped)`)
      } else {
        toast.error(`Restore completed with ${report.failed} error(s)`)
      }
      return { restoreReport: report }
    } catch (e) {
      toast.error(`Restore failed: ${e instanceof Error ? e.message : 'Unknown error'}`)
    }
  }

  const handleSchemaContextMenu = (e: React.MouseEvent, conn: Connection, schema: string) => {
    e.preventDefault()
    e.stopPropagation()
    setSchemaMenu({ x: e.clientX, y: e.clientY, conn, schema })
  }

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (schemaMenuRef.current && !schemaMenuRef.current.contains(e.target as Node)) {
        setSchemaMenu(null)
      }
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu({ visible: false, x: 0, y: 0 })
      }
    }
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSchemaMenu(null)
        setContextMenu({ visible: false, x: 0, y: 0 })
      }
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', keyHandler)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', keyHandler)
    }
  }, [])

  const handleToggleDefault = useCallback(async (conn: Connection, schema: string) => {
    const newDefault = conn.defaultDatabase === schema ? undefined : schema;
    try {
      const full = await connectionService.getOne(conn.id);
      await connectionService.update(conn.id, { ...full, defaultDatabase: newDefault });
      queryClient.invalidateQueries({ queryKey: ['connections'] });
      toast.success(newDefault ? `"${schema}" set as default` : 'Default removed');
    } catch (e) {
      toast.error(`Failed to update default: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
  }, [queryClient]);

  const handleSchemaDoubleClick = async (conn: Connection, schema: string) => {
    try {
      if (!connectedConnectionIds.includes(conn.id)) {
        await onConnect(conn)
      }
      setActiveConnection(conn)
      if (location.pathname === '/query') {
        const state = useAppStore.getState()
        const existingTab = state.tabs.find(t => t.connectionId === conn.id)
        if (existingTab) {
          state.setActiveTabId(existingTab.id)
          setActiveConnectionDatabase(schema)
        } else {
          addTab(conn.id, schema)
        }
      } else if (location.pathname === '/diagram') {
        setActiveConnectionDatabase(schema)

        const { activeDiagramId, setDiagramConnection } = useDiagramStore.getState()
        if (activeDiagramId) {
          setDiagramConnection(activeDiagramId, conn.id, schema)
        }
        queryClient.invalidateQueries({ queryKey: ['schemas', conn.id] })
        queryClient.invalidateQueries({ queryKey: ['tables', conn.id] })
        queryClient.invalidateQueries({ queryKey: ['diagram', conn.id] })
      } else {

        setActiveConnectionDatabase(schema)
        const store = useAppStore.getState()
        const activeTabId = store.explorer.activeExplorerTabId
        const activeTab = activeTabId ? store.explorerTabs[activeTabId] : null

        const resetObjectContext = {
          selectedItem: { name: '', type: DatabaseObjectType.TRIGGER },
          activeTab: ExplorerTab.COLUMNS,
          executionStatus: ExecutionStatus.IDLE,
          executionError: null,
          socketResults: null,
          page: 0,
          editableDdl: '',
          filter: '',
        }
        if (activeTab && activeTab.connectionId === conn.id) {
          updateExplorerTab(activeTabId!, { database: schema, ...resetObjectContext })
          setExplorerState({ activeExplorerTabId: activeTabId! })
        } else {

          const emptySlot = Object.values(store.explorerTabs).find(
            (t) => t.connectionId === conn.id && !t.selectedItem?.name,
          )
          if (emptySlot) {
            updateExplorerTab(emptySlot.id, { database: schema, ...resetObjectContext })
            setExplorerState({ activeExplorerTabId: emptySlot.id })
          } else {
            addExplorerTab({
              id: `${conn.id}:${schema}:__db__`,
              connectionId: conn.id,
              database: schema,
              pageSize: 50,
              ...resetObjectContext,
            })
          }
        }
        queryClient.invalidateQueries({ queryKey: ['connections'] })
        queryClient.invalidateQueries({ queryKey: ['schemas', conn.id] })
        queryClient.invalidateQueries({ queryKey: ['tables', conn.id] })
        queryClient.invalidateQueries({ queryKey: ['views', conn.id] })
        queryClient.invalidateQueries({ queryKey: ['procedures', conn.id] })
        queryClient.invalidateQueries({ queryKey: ['triggers', conn.id] })
        queryClient.invalidateQueries({ queryKey: ['functions', conn.id] })
        navigate('/explorer')
      }

      if (conn.type === 'redis') {
        schemaService.switchDatabase(conn.id, schema).catch((e) => {
          console.error('Backend database switch failed (non-critical):', e)
        })
      } else if (conn.type === DatabaseType.MONGODB) {
        await schemaService.switchDatabase(conn.id, schema)
        queryClient.invalidateQueries({ queryKey: ['schemas', conn.id] })
      } else {

        schemaService.switchSchema(conn.id, schema).catch((e) => {
          console.error('Backend schema switch failed (non-critical):', e)
        })
      }
    } catch (e) {
      toast.error(`Failed to switch schema: ${e instanceof Error ? e.message : 'Unknown error'}`)
    }
  }

  const handleSchemaDatabaseDoubleClick = async (conn: Connection, dbName: string, schema: string) => {
    setActiveDatabaseName(dbName)
    await handleSchemaDoubleClick(conn, schema)
  }

  const handleDatabaseDoubleClick = async (conn: Connection, dbName: string) => {
    try {
      setActiveDatabaseName(dbName)
      if (!connectedConnectionIds.includes(conn.id)) {
        await onConnect(conn)
      }
      await schemaService.switchDatabase(conn.id, dbName)
      if (conn.type === DatabaseType.REDIS) {

        await handleSchemaDoubleClick(conn, dbName)
        return
      }
      const schemas = await schemaService.getSchemas(conn.id)
      const schema =
        conn.type === DatabaseType.SQLSERVER
          ? (schemas.find((s) => s.toLowerCase() === 'dbo') ??
            schemas.find((s) => !/^db_/.test(s)) ??
            schemas[0] ??
            'dbo')
          : conn.type === DatabaseType.POSTGRES
            ? (schemas.find((s) => s === 'public') ?? schemas[0] ?? 'public')
            : schemas[0] ?? ''
      await handleSchemaDoubleClick(conn, schema)
    } catch (e) {
      toast.error(`Failed to switch database: ${e instanceof Error ? e.message : 'Unknown error'}`)
    }
  }

  const handleRedisNamespaceDoubleClick = async (conn: Connection, dbName: string, namespace: string) => {
    try {
      await handleDatabaseDoubleClick(conn, dbName)
      const store = useAppStore.getState()
      const activeTabId = store.explorer.activeExplorerTabId
      if (activeTabId) {
        updateExplorerTab(activeTabId, {
          selectedItem: { name: namespace, type: DatabaseObjectType.TABLE },
          activeTab: ExplorerTab.DATA,
          executionStatus: ExecutionStatus.IDLE,
          executionError: null,
          socketResults: null,
          page: 0,
        })
      }
      queryClient.invalidateQueries({ queryKey: ['tables', conn.id, dbName] })
      queryClient.invalidateQueries({ queryKey: ['redis-keys', conn.id, dbName] })
    } catch (e) {
      toast.error(`Failed to explore namespace: ${e instanceof Error ? e.message : 'Unknown error'}`)
    }
  }

  const handleConnectionSingleClick = async (conn: Connection) => {
    if (connectingRef.current.has(conn.id)) return
    setSelectedConnId(conn.id)
    if (connectedConnectionIds.includes(conn.id)) {
      setActiveConnection(conn)
      openScriptTabForConnection(conn.id)
      return
    }
    connectingRef.current.add(conn.id)
    setConnectingId(conn.id)
    try {

      await onConnect(conn)
      setExpandedConnId(conn.id)
      setLoadingConnId(conn.id)
    } catch (e) {
      toast.error(`Failed to connect: ${e instanceof Error ? e.message : 'Unknown error'}`)
    } finally {
      connectingRef.current.delete(conn.id)
      setConnectingId(null)
    }
  }

  const handleConnectionDoubleClick = async (conn: Connection) => {
    const willExpand = expandedConnId !== conn.id
    if (willExpand && !connectedConnectionIds.includes(conn.id)) {
      if (connectingRef.current.has(conn.id)) return
      connectingRef.current.add(conn.id)
      setConnectingId(conn.id)
      try {
        await onConnect(conn)
      } catch {
        connectingRef.current.delete(conn.id)
        setConnectingId(null)
        return
      }
      connectingRef.current.delete(conn.id)
      setConnectingId(null)
    }
    setExpandedConnId(willExpand ? conn.id : null)
    if (willExpand) setLoadingConnId(conn.id)
  }

  const handleContentLoaded = useCallback((connId: string) => {
    setLoadingConnId((prev) => prev === connId ? null : prev)
  }, [])

  const handleResizePointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault()
    isResizing.current = true
    setIsResizingActive(true)
    const startX = e.clientX
    const startWidth = sidebarWidth
    const onMove = (ev: PointerEvent) => {
      if (!isResizing.current) return
      const rawWidth = startWidth + ev.clientX - startX
      if (rawWidth < 140) {
        setSidebarWidth(56)
      } else {
        const clamped = Math.max(180, Math.min(600, rawWidth))
        prevExpandedWidth.current = clamped
        setSidebarWidth(clamped)
      }
    }
    const onUp = () => {
      isResizing.current = false
      setIsResizingActive(false)
      setSidebarWidth((w) => {
        localStorage.setItem('sidebarWidth', String(w))
        return w
      })
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [sidebarWidth])

  return (
    <div
      className={cn(
        "border-r border-[var(--border-soft)] bg-[var(--bg-card-side)] flex flex-col h-full relative shrink-0 transition-[width] duration-150 ease-out select-none",
        isResizingActive && 'transition-none'
      )}
      style={{ width: isCompact ? 56 : sidebarWidth }}
    >
      {/* Sidebar Header */}
      <div className={cn(
        'border-b border-[var(--border-soft)] bg-[var(--bg-chrome)] flex items-center transition-all',
        isCompact ? 'flex-col gap-2 py-2.5 px-1.5 justify-center' : 'px-3 py-2 justify-between'
      )}>
        {isCompact ? (
          <>
            <button
              onClick={toggleCompact}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border border-transparent hover:border-[var(--border-soft)] transition-all"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
            <button
              onClick={onNew}
              title="Add connection"
              aria-label="Add connection"
              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border border-transparent hover:border-[var(--border-soft)] transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 select-none min-w-0">
              <span
                onDoubleClick={() => navigate('/')}
                className="font-semibold text-xs text-[var(--text-h)] tracking-tight cursor-pointer truncate"
              >
                Connections
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--surface-2)] text-[var(--muted-2)] border border-[var(--border-soft)] shrink-0">
                {connections.length}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={onNew}
                title="Add connection"
                aria-label="Add connection"
                className="p-1 rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border border-transparent hover:border-[var(--border-soft)] transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={toggleCompact}
                title="Collapse sidebar to icon mode"
                aria-label="Collapse sidebar to icon mode"
                className="p-1 rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] border border-transparent hover:border-[var(--border-soft)] transition-all"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Quick Search / Filter Input */}
      {!isCompact && (
        <div className="px-2.5 py-2 border-b border-[var(--border-soft)] bg-[var(--bg-card-side)]">
          <div className="flex items-center gap-2 px-2 h-7 rounded-[var(--radius-xs)] border border-[var(--border-soft)] bg-[var(--panel)] text-[var(--muted-2)] focus-within:border-[var(--accent)] focus-within:ring-1 focus-within:ring-[var(--accent)]/30 transition-all">
            <Search className="w-3.5 h-3.5 shrink-0 text-[var(--muted-2)]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter connections…"
              spellCheck={false}
              className="w-full bg-transparent border-none outline-none text-xs text-[var(--text-h)] placeholder:text-[var(--muted-2)]/70 h-full p-0 font-sans"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="p-0.5 text-[var(--muted-2)] hover:text-[var(--text-h)]">
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto py-2 scrollbar-thin">
        {/* Active Sessions Counter */}
        {isCompact ? (
          <div className="flex justify-center py-1.5 border-b border-[var(--border-soft)]/60" title={`${connectedConnectionIds.length} active sessions`}>
            <span className={cn(
              'w-2 h-2 rounded-full transition-all',
              connectedConnectionIds.length > 0 ? 'bg-[var(--ok)] animate-pulse shadow-[0_0_6px_var(--ok)] ring-1 ring-[var(--ok)]/30' : 'bg-[var(--muted-2)]/30'
            )} />
          </div>
        ) : (
          <div className="flex items-center justify-between px-3 pb-2 pt-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-2)]">
              Live Sessions
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-[var(--ok)]/10 text-[var(--ok)] border border-[var(--ok)]/20">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--ok)] animate-pulse" />
              {connectedConnectionIds.length} active
            </span>
          </div>
        )}

        {connections.length === 0 && (
          <div className="flex flex-col items-center justify-center py-8 px-2 text-center">
            <Server className="w-6 h-6 text-[var(--muted-2)]/30 mb-2" />
            {!isCompact && <p className="text-[var(--muted)]/50 mb-3 text-xs">No connections yet</p>}
            <Button variant="primary" size="sm" onClick={onNew} className={isCompact ? 'p-1.5 h-auto' : ''}>
              <Plus className="w-3 h-3" />
              {!isCompact && <span>Add Connection</span>}
            </Button>
          </div>
        )}

        {searchQuery && !isCompact && filteredConnections.length === 0 && (
          <div className="py-8 px-4 text-center text-xs text-[var(--muted-2)]">
            No connections matching &ldquo;{searchQuery}&rdquo;
          </div>
        )}

        {isCompact ? (
          <div className="space-y-1.5 px-1.5 py-1">
            {filteredConnections.map((conn) => {
              const isConnected = connectedConnectionIds.includes(conn.id)
              const isActive = isConnected && activeConnection?.id === conn.id
              const hasError = isConnected && Boolean(connectionErrors[conn.id])
              const config = getEngineConfig(conn.type as DatabaseType)
              const EngineIcon = config.icon
              const isPrd = conn.environment === Environment.PRODUCTION
              const tooltip = `${conn.name}\n${config.label} • ${conn.environment ? conn.environment.toUpperCase() : 'DEV'}\n${conn.host}:${conn.port}${conn.database ? ` (${conn.database})` : ''}${isConnected ? ` • ${pseudoPing(conn.id)}ms` : ''}`

              return (
                <div
                  key={conn.id}
                  onClick={() => handleConnectionSingleClick(conn)}
                  onDoubleClick={() => handleConnectionDoubleClick(conn)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setContextMenu({ visible: true, x: e.clientX, y: e.clientY, connId: conn.id })
                  }}
                  title={tooltip}
                  className={cn(
                    'group relative flex items-center justify-center w-9 h-9 mx-auto rounded-[var(--radius-xs)] cursor-pointer select-none transition-all duration-150',
                    isActive
                      ? 'bg-[var(--panel)] border border-[var(--accent)] shadow-xs ring-1 ring-[var(--accent)]/30'
                      : isConnected
                        ? 'bg-[var(--panel)] border border-[var(--border)] hover:border-[var(--accent)]/50 hover:bg-[var(--surface-hover)]'
                        : 'border border-transparent hover:border-[var(--border-soft)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  {/* Engine Icon */}
                  <div className={cn(
                    'flex items-center justify-center w-7 h-7 rounded-[var(--radius-xs)] transition-colors',
                    isActive ? 'bg-[var(--accent)]/10' : config.bgClass
                  )}>
                    <EngineIcon className={cn('w-4 h-4', isActive ? 'text-[var(--accent)]' : config.textClass)} />
                  </div>

                  {/* Spinner Overlay */}
                  {(connectingId === conn.id || loadingConnId === conn.id) && (
                    <div className="absolute inset-0 bg-black/25 rounded-[var(--radius-xs)] flex items-center justify-center backdrop-blur-xs">
                      <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin" />
                    </div>
                  )}

                  {/* Status Dot Indicator (bottom-right) */}
                  <span
                    className={cn(
                      'absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[var(--bg-card-side)]',
                      hasError
                        ? 'bg-[var(--danger)]'
                        : isConnected
                          ? 'bg-[var(--ok)] shadow-[0_0_4px_var(--ok)] ring-1 ring-[var(--ok)]/20'
                          : 'bg-transparent'
                    )}
                  />

                  {/* Production Badge Indicator (top-left) */}
                  {isPrd && (
                    <span className="absolute -top-0.5 -left-0.5 w-1.5 h-1.5 rounded-full bg-[var(--danger)] border border-[var(--bg-card-side)]" />
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="space-y-1 px-2">
            {ENGINE_ORDER.map((engineType) => {
              const engineConns = groupedConnections[engineType]
              if (engineConns.length === 0) return null
              const config = getEngineConfig(engineType)
              const EngineIcon = config.icon
              const isGroupExpanded = searchQuery ? true : expandedGroups[engineType]

              return (
                <div key={engineType} className="mb-1">
                  <button
                    onClick={() => toggleGroup(engineType)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-xs)] hover:bg-[var(--surface-hover)] transition-all group select-none"
                  >
                    <ChevronDown className={cn(
                      'w-3.5 h-3.5 text-[var(--muted-2)] transition-transform duration-200 shrink-0',
                      !isGroupExpanded && '-rotate-90'
                    )} />
                    <div className={cn(
                      'flex items-center justify-center w-5 h-5 rounded-[var(--radius-xs)] shrink-0',
                      config.bgClass
                    )}>
                      <EngineIcon className={cn('w-3 h-3', config.textClass)} />
                    </div>
                    <span className="font-semibold uppercase tracking-wider text-[var(--muted)] text-[10.5px] group-hover:text-[var(--text-h)] truncate">
                      {config.label}
                    </span>
                    <span className="text-[var(--muted-2)] font-mono text-[10px] ml-auto px-1.5 py-0.2 rounded-full bg-[var(--surface-2)] border border-[var(--border-soft)] shrink-0">
                      {engineConns.length}
                    </span>
                  </button>

                  {isGroupExpanded && (
                    <div className="space-y-1 ml-2 mt-0.5">
                      {engineConns.map((conn) => {
                        const isConnected = connectedConnectionIds.includes(conn.id)
                        const isActive = isConnected && activeConnection?.id === conn.id
                        const hasError = isConnected && Boolean(connectionErrors[conn.id])
                        const isExpanded = expandedConnId === conn.id

                        return (
                          <div
                            key={conn.id}
                            className={cn(
                              'group relative rounded-[var(--radius-sm)] border transition-all duration-150 mb-1 overflow-hidden',
                              isActive
                                ? 'bg-[var(--panel)] border-[var(--accent)] shadow-xs'
                                : isConnected
                                  ? 'bg-[var(--panel)]/90 border-[var(--border)] hover:border-[var(--accent)]/40 hover:bg-[var(--panel)]'
                                  : 'border-transparent hover:border-[var(--border-soft)] hover:bg-[var(--surface-hover)]'
                            )}
                          >
                            {/* Active / Connected Status Stripe */}
                            {isConnected && (
                              <div className={cn(
                                'absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full',
                                hasError ? 'bg-[var(--danger)]' : 'bg-[var(--ok)]'
                              )} />
                            )}

                            <div
                              className="flex items-start gap-2.5 px-2.5 py-2 cursor-pointer select-none"
                              title="Double click to list schemas / toggle expand"
                              onClick={() => handleConnectionSingleClick(conn)}
                              onDoubleClick={() => handleConnectionDoubleClick(conn)}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                setContextMenu({ visible: true, x: e.clientX, y: e.clientY, connId: conn.id })
                              }}
                            >
                              {/* Status Dot */}
                              <div className="pt-1 shrink-0">
                                <span
                                  className={cn(
                                    'block w-2 h-2 rounded-full shrink-0 transition-all',
                                    isConnected
                                      ? 'bg-[var(--ok)] ring-2 ring-[var(--ok)]/20 shadow-[0_0_6px_var(--ok)]'
                                      : 'bg-[var(--muted-2)]/30'
                                  )}
                                />
                              </div>

                              {/* Engine Icon */}
                              <div className={cn(
                                'flex items-center justify-center w-6 h-6 rounded-[var(--radius-xs)] shrink-0 mt-0.5',
                                config.bgClass
                              )}>
                                <EngineIcon className={cn('w-3.5 h-3.5', config.textClass)} />
                              </div>

                              {/* Title & Host Info */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={cn(
                                    'text-xs truncate leading-tight font-medium min-w-0 flex-1',
                                    isActive ? 'font-semibold text-[var(--text-h)]' : 'text-[var(--text)]'
                                  )}>
                                    {conn.name}
                                  </span>
                                  {(connectingId === conn.id || loadingConnId === conn.id) && (
                                    <Loader2 className="w-3 h-3 text-[var(--accent)] animate-spin shrink-0" />
                                  )}
                                  {hasError && (
                                    <span title={connectionErrors[conn.id]!} className="shrink-0">
                                      <AlertTriangle className="w-3 h-3 text-[var(--danger)]" />
                                    </span>
                                  )}
                                  <EnvChip env={conn.environment} />
                                  {conn.ssh && (
                                    <span className="text-[9px] font-mono font-medium px-1 py-0.2 rounded-[var(--radius-xs)] text-[#0284c7] dark:text-[#38bdf8] bg-[#0284c7]/10 border border-[#0284c7]/30 shrink-0">
                                      SSH
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px] font-mono text-[var(--muted)] truncate">
                                  <Server className="w-2.5 h-2.5 text-[var(--muted-2)] shrink-0" />
                                  <span className="truncate">
                                    {conn.host}:{conn.port}
                                  </span>
                                </div>
                              </div>

                              {/* Meta actions & ping */}
                              <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                                {isConnected && !hasError && (
                                  <span className="text-[9.5px] font-mono font-medium text-[var(--ok)] bg-[var(--ok)]/10 border border-[var(--ok)]/20 px-1 py-0.2 rounded-[var(--radius-xs)] mr-0.5 shrink-0">
                                    {pseudoPing(conn.id)}ms
                                  </span>
                                )}
                                <button
                                  onClick={(e) => { e.stopPropagation(); onEdit(conn); }}
                                  title="Edit connection"
                                  className="p-1 rounded-[var(--radius-xs)] opacity-0 group-hover:opacity-100 text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] transition-all shrink-0"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                {isConnected && (
                                  <button
                                    onClick={async (e) => {
                                      e.stopPropagation()
                                      if (connectingId === conn.id) return
                                      const willExpand = expandedConnId !== conn.id
                                      if (willExpand && !connectedConnectionIds.includes(conn.id)) {
                                        setConnectingId(conn.id)
                                        try {
                                          await onConnect(conn)
                                        } catch {
                                          setConnectingId(null)
                                          return
                                        }
                                        setConnectingId(null)
                                      }
                                      setExpandedConnId(expandedConnId === conn.id ? null : conn.id)
                                    }}
                                    title={isExpanded ? 'Collapse schemas' : 'Expand schemas'}
                                    className="p-1 rounded-[var(--radius-xs)] text-[var(--muted)] hover:text-[var(--text-h)] hover:bg-[var(--surface-hover)] transition-all shrink-0"
                                  >
                                    <ChevronDown className={cn(
                                      'w-3.5 h-3.5 transition-transform duration-200',
                                      isExpanded && 'rotate-180'
                                    )} />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Expanded schemas container */}
                            {isExpanded && (
                              <div className="pt-1.5 pb-2 px-2 border-t border-[var(--border-soft)] bg-[var(--panel-2)]/60 rounded-b-[var(--radius-sm)] animate-in slide-in-from-top-0.5 duration-150">
                                <div className="pl-2 ml-1 border-l border-[var(--border-soft)] space-y-0.5">
                                  {conn.type === DatabaseType.POSTGRES || conn.type === DatabaseType.SQLSERVER || conn.type === DatabaseType.REDIS ? (
                                    <PostgresContent
                                      conn={conn}
                                      activeConnection={activeConnection}
                                      activeDatabaseName={activeDatabaseName}
                                      onSelect={handleSchemaDoubleClick}
                                      onSelectSchema={handleSchemaDatabaseDoubleClick}
                                      onSelectDatabase={conn.type === DatabaseType.POSTGRES || conn.type === DatabaseType.SQLSERVER || conn.type === DatabaseType.REDIS ? handleDatabaseDoubleClick : undefined}
                                      onSelectRedisNamespace={conn.type === DatabaseType.REDIS ? handleRedisNamespaceDoubleClick : undefined}
                                      onSchemaContextMenu={handleSchemaContextMenu}
                                      onToggleDefault={handleToggleDefault}
                                      onLoaded={() => handleContentLoaded(conn.id)}
                                      onConnect={onConnect}
                                    />
                                  ) : (
                                    <SchemaContent
                                      conn={conn}
                                      activeConnection={activeConnection}
                                      onSelect={handleSchemaDoubleClick}
                                      onToggleDefault={handleToggleDefault}
                                      onSchemaContextMenu={handleSchemaContextMenu}
                                      onLoaded={() => handleContentLoaded(conn.id)}
                                      onOpenCredentials={(target, database) => setCredentialsTarget({ conn: target, database })}
                                      onConnect={onConnect}
                                    />
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
        {contextMenu.visible && contextMenu.connId && connectedConnectionIds.includes(contextMenu.connId) && (
          <ConnectionContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            connId={contextMenu.connId}
            connections={connections}
            onDisconnect={onDisconnect}
            onConnect={onConnect}
            onClose={() => setContextMenu({ visible: false, x: 0, y: 0 })}
            queryClient={queryClient}
            setPromptModal={setPromptModal}
            containerRef={contextMenuRef}
          />
        )}

        {schemaMenu && (
          <SchemaContextMenu
            ref={schemaMenuRef}
            x={schemaMenu.x}
            y={schemaMenu.y}
            conn={schemaMenu.conn}
            schema={schemaMenu.schema}
            onClose={() => setSchemaMenu(null)}
            queryClient={queryClient}
            setPromptModal={setPromptModal}
            handleDumpClick={handleDumpClick}
            handleRestoreClick={handleRestoreClick}
            handleCredentialsClick={handleCredentialsClick}
            onCreateSchemaClick={() => setShowCreateSchema({ conn: schemaMenu.conn, schema: schemaMenu.schema })}
          />
        )}

        {tableSelection && tableSelection.mode === 'dump' && (
          <DumpRestoreModal
            mode="dump"
            schema={tableSelection.schema}
            connId={tableSelection.conn.id}
            objects={tableSelection.objects}
            onStart={handleDumpStart}
            onClose={() => setTableSelection(null)}
          />
        )}

        {tableSelection && tableSelection.mode === 'restore' && (
          <DumpRestoreModal
            mode="restore"
            schema={tableSelection.schema}
            connId={tableSelection.conn.id}
            objects={tableSelection.objects}
            onStart={handleRestoreStart}
            onClose={() => setTableSelection(null)}
          />
        )}

        {promptModal && (
          <PromptModal
            title={promptModal.title}
            message={promptModal.message}
            confirmLabel={promptModal.confirmLabel}
            destructive={promptModal.destructive}
            inputPlaceholder={promptModal.inputPlaceholder}
            requireInput={promptModal.requireInput}
            onConfirm={promptModal.onConfirm}
            onClose={() => setPromptModal(null)}
          />
        )}

        {showCreateSchema && (
          <CreateSchemaModal
            conn={showCreateSchema.conn}
            onClose={() => setShowCreateSchema(null)}
            onCreated={() => {
              queryClient.invalidateQueries({ queryKey: ['databases', showCreateSchema.conn.id] })
              queryClient.invalidateQueries({ queryKey: ['schemas', showCreateSchema.conn.id] })
              setShowCreateSchema(null)
            }}
          />
        )}

        {credentialsTarget && (
          <DatabaseCredentialsModal
            connId={credentialsTarget.conn.id}
            connName={credentialsTarget.conn.name}
            database={credentialsTarget.database}
            onClose={() => setCredentialsTarget(null)}
            onSaved={async () => {
              const { conn, database } = credentialsTarget
              try {
                await schemaService.switchDatabase(conn.id, database)
              } catch (e) {
                toast.error(`Failed to apply credentials: ${e instanceof Error ? e.message : 'Unknown error'}`)
              }
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['databases', conn.id] }),
                queryClient.invalidateQueries({ queryKey: ['schemas', conn.id] }),
                queryClient.invalidateQueries({ queryKey: ['schemas', conn.id, database] }),
                queryClient.invalidateQueries({ queryKey: ['tables', conn.id] }),
                queryClient.invalidateQueries({ queryKey: ['views', conn.id] }),
              ])
            }}
          />
        )}
      </div>
      <div
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-accent/40 active:bg-accent/60 transition-colors z-10"
        onPointerDown={handleResizePointerDown}
      />
    </div>
  )
}
