import { Code, Play, X, AlertCircle } from 'lucide-react'
import { Sidebar } from '@/components/explorer/Sidebar'
import { ObjectDetail } from '@/components/explorer/ObjectDetail'
import { useExplorer } from '@/hooks/useExplorer'
import { ExecutionStatus, DatabaseType } from '@/types/database'
import { getEngineConfig } from '@/lib/engine-icons'
import { cn } from '@/lib/utils'

export default function Explorer() {
  const {
    activeConnection,
    search,
    setSearch,
    selectedItem,
    setSelectedItem,
    sidebarTab,
    setSidebarTab,
    activeTab,
    setActiveTab,
    currentSchema,
    page,
    setPage,
    pageSize,
    setPageSize,
    executionStatus,
    executionError,
    socketResults,
    setSocketResults,
    setExecutionStatus,
    setExecutionError,
    editableDdl,
    setEditableDdl,
    paramValues,
    setParamsValues,
    showParamModal,
    setShowParamModal,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isLoadingSidebar,
    filteredItems,
    columns,
    isLoadingColumns,
    indexes,
    isLoadingIndexes,
    foreignKeys,
    isLoadingForeignKeys,
    constraints,
    isLoadingConstraints,
    isLoadingDDL,
    parameters,
    updateDdlMutation,
    editColumnMutation,
    dropColumnMutation,
    dropIndexMutation,
    renameIndexMutation,
    dropForeignKeyMutation,
    renameForeignKeyMutation,
    dropConstraintMutation,
    updateCell,
    errorDDL,
    handleExecute,
    handleCancel,
    handleRefetch,
    refreshExplorerData,
    filter,
    setFilter,
    dbType,
    isMongoDB,
    explorerTabs,
    activeExplorerTabId,
    removeExplorerTab,
    setExplorerState,
    connections,
    connectedConnectionIds,
    switchExplorerConnection,
  } = useExplorer()

  if (!activeConnection) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
        <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center">
          <AlertCircle className="w-8 h-8 text-muted-foreground" />
        </div>
        <div>
          <h2 className="text-xl font-bold">No Connection Active</h2>
          <p className="text-muted-foreground">Select a connection first to explore the schema.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] gap-4">
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border border-border rounded-xl bg-card px-2 py-1.5 shrink-0">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-2 shrink-0">
          Connections
        </span>
        {connections
          .filter((conn) => connectedConnectionIds.includes(conn.id))
          .map((conn) => {
            const config = getEngineConfig(conn.type)
            const EngineIcon = config.icon
            const isActive = activeConnection?.id === conn.id
            return (
              <button
                key={conn.id}
                onClick={() => switchExplorerConnection(conn)}
                title={isActive ? `${conn.name} (active)` : `Switch to ${conn.name}`}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-sm)] text-xs font-medium whitespace-nowrap transition-all duration-150',
                  isActive
                    ? 'bg-[var(--surface-active)] text-[var(--accent)] border border-[var(--border-soft)] shadow-sm font-semibold'
                    : 'text-[var(--muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-h)]',
                )}
              >
                <span className={cn('flex items-center justify-center w-5 h-5 rounded', config.bgClass)}>
                  <EngineIcon className={cn('w-3 h-3', config.textClass)} />
                </span>
                <span className="truncate max-w-[160px]">{conn.name}</span>
              </button>
            )
          })}
      </div>
      <div className="flex-1 flex gap-6 relative overflow-hidden">
        {showParamModal && (
          <div className="fixed inset-0 z-[100] bg-background flex items-center justify-center p-4">
            <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md overflow-hidden text-left">
              <div className="p-4 border-b border-border bg-muted/20 flex justify-between items-center">
                <h4 className="font-bold flex items-center gap-2">
                  <Code className="w-4 h-4 text-primary" />
                  Execution Parameters
                </h4>
                <button onClick={() => setShowParamModal(false)} className="p-1 hover:bg-muted rounded"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-6 space-y-4">
                <p className="text-xs text-muted-foreground">Provide the required parameters to execute <b>{selectedItem?.name}</b>.</p>
                {parameters?.map(p => (
                  <div key={p.name} className="space-y-1.5">
                    <label className="text-[var(--ch-text-10)] font-bold uppercase tracking-wider text-muted-foreground flex justify-between">
                      {p.name} <span className="text-primary/70">{p.type} ({p.mode})</span>
                    </label>
                    <input
                      type="text"
                      value={paramValues[p.name] || ''}
                      onChange={(e) => setParamsValues(prev => ({ ...prev, [p.name]: e.target.value }))}
                      className="w-full bg-muted/50 border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary/50"
                      placeholder={`Enter value for ${p.name}...`}
                    />
                  </div>
                ))}
                <div className="pt-4 flex gap-3">
                  <button
                    onClick={() => setShowParamModal(false)}
                    className="flex-1 px-4 py-2 rounded-lg border border-border text-sm font-bold bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleExecute(true)}
                    className="flex-1 bg-primary text-primary-foreground px-4 py-2 rounded-lg text-sm font-bold hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Execute
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <Sidebar
          sidebarTab={sidebarTab}
          setSidebarTab={setSidebarTab}
          currentSchema={currentSchema}
          connectionId={activeConnection?.id}
          handleRefetch={handleRefetch}
          isLoadingSidebar={isLoadingSidebar}
          search={search}
          setSearch={setSearch}
          filteredItems={filteredItems || []}
          selectedItem={selectedItem}
          setSelectedItem={setSelectedItem}
          setPage={setPage}
          setSocketResults={setSocketResults}
          setExecutionStatus={setExecutionStatus}
          setExecutionError={setExecutionError}
          setParamsValues={setParamsValues}
          setActiveTab={setActiveTab}
          isCollapsed={isSidebarCollapsed}
          onToggle={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          dbType={dbType}
        />

        <div className="flex-1 border border-border rounded-xl bg-card flex flex-col overflow-hidden">
          <ObjectDetail
            explorerTabs={explorerTabs}
            activeExplorerTabId={activeExplorerTabId}
            removeExplorerTab={removeExplorerTab}
            setExplorerState={setExplorerState}
            connection={activeConnection}
            selectedItem={selectedItem}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            columns={columns}
            isLoadingColumns={isLoadingColumns}
            indexes={indexes}
            isLoadingIndexes={isLoadingIndexes}
            foreignKeys={foreignKeys}
            isLoadingForeignKeys={isLoadingForeignKeys}
            constraints={constraints}
            isLoadingConstraints={isLoadingConstraints}
            isLoadingData={executionStatus === ExecutionStatus.EXECUTING}
            executionStatus={executionStatus}
            executionError={executionError}
            queryData={socketResults}
            pageSize={pageSize}
            setPageSize={setPageSize}
            page={page}
            setPage={setPage}
            handleExecute={handleExecute}
            handleCancel={handleCancel}
            updateCell={updateCell}
            refreshExplorerData={refreshExplorerData}
            isLoadingDDL={isLoadingDDL}
            errorDDL={errorDDL}
            editableDdl={editableDdl}
            setEditableDdl={setEditableDdl}
            updateDdlMutation={updateDdlMutation}
            editColumnMutation={editColumnMutation}
            dropColumnMutation={dropColumnMutation}
            dropIndexMutation={dropIndexMutation}
            renameIndexMutation={renameIndexMutation}
            dropForeignKeyMutation={dropForeignKeyMutation}
            renameForeignKeyMutation={renameForeignKeyMutation}
            dropConstraintMutation={dropConstraintMutation}
            filter={filter}
            setFilter={setFilter}
            currentSchema={currentSchema}
            isMongoDB={isMongoDB}
            isRedis={dbType === DatabaseType.REDIS}
          />
        </div>
      </div>
    </div>
  )
}
