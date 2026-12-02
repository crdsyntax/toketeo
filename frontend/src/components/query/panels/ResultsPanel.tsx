import { useState } from 'react';
import { Table2, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { QueryTab } from '@/store/useAppStore';
import type { DbRow, DbValue } from '@/types/database';
import { ExecutionStatus } from '@/types/database';

import { ResultsPanelHeader } from './results/ResultsPanelHeader';
import { ResultsPanelError } from './results/ResultsPanelError';
import { ResultsPanelTable } from './results/ResultsPanelTable';
import { ResultsPanelSkeleton } from './results/ResultsPanelSkeleton';
import { JsonResultsView } from '@/components/ui/JsonResultsView';
import { VisualizePanel } from './VisualizePanel';
import { ReviewChangePanel } from '@/components/ui/ReviewChangePanel';
import type { SqlFixResult } from '@/types/assistant';
import { ScriptLivePanel } from '../ScriptLivePanel';
import type { ScriptLiveStatement } from '@/services/query.service';

const LIMIT_OPTIONS = [
  { label: '100 rows', value: 100 },
  { label: '500 rows', value: 500 },
  { label: '1 000 rows', value: 1000 },
  { label: '5 000 rows', value: 5000 },
  { label: 'No limit', value: 0 },
];

interface ResultsPanelProps {
  activeTab: QueryTab | null;
  panels: { editor: boolean; results: boolean };
  togglePanel: (panel: 'editor' | 'results') => void;
  editingCell: { rowIndex: number; column: string; value: DbValue } | null;
  setEditingCell: (cell: { rowIndex: number; column: string; value: DbValue } | null) => void;
  handleSave: () => void;
  pendingEdit: { rowIndex: number; column: string; prevValue: DbValue; nextValue: DbValue } | null;
  confirmPendingEdit: () => void;
  discardPendingEdit: () => void;
  setShowResultModal: (show: boolean) => void;
  requestSort: (key: string) => void;
  sortConfig: { key: string; direction: 'asc' | 'desc' } | null;
  sortedRows: DbRow[];
  updateTabResults: (tabId: string, updates: Partial<QueryTab>) => void;
  handlePageChange: (page: number) => void;
  setContextMenuSql: (menu: { x: number, y: number, row: DbRow } | null) => void;
  selectedRowIndexes: Set<number>;
  setSelectedRowIndexes: React.Dispatch<React.SetStateAction<Set<number>>>;
  selectionAnchor: number | null;
  setSelectionAnchor: React.Dispatch<React.SetStateAction<number | null>>;
  queryLimit: number;
  setQueryLimit: (limit: number) => void;
  safeDeleteSuggestion: string | null;
  setSafeDeleteSuggestion: (suggestion: string | null) => void;
  sqlFixSuggestion: SqlFixResult | null;
  setSqlFixSuggestion: (suggestion: SqlFixResult | null) => void;
  sqlFixLoading: boolean;
  scriptLive: ScriptLiveStatement[] | null;
  scriptLiveRunning: boolean;
  onShowScriptSummary: () => void;
  onCloseScriptLive?: () => void;
  isMongo?: boolean;
  handleCopyCell?: (row: DbRow, column: string) => void;
}

export function ResultsPanel({
  activeTab,
  panels,
  togglePanel,
  editingCell,
  setEditingCell,
  handleSave,
  pendingEdit,
  confirmPendingEdit,
  discardPendingEdit,
  setShowResultModal,
  requestSort,
  sortConfig,
  sortedRows,
  updateTabResults,
  handlePageChange,
  setContextMenuSql,
  selectedRowIndexes,
  setSelectedRowIndexes,
  selectionAnchor,
  setSelectionAnchor,
  queryLimit,
  setQueryLimit,
  safeDeleteSuggestion,
  setSafeDeleteSuggestion,
  sqlFixSuggestion,
  setSqlFixSuggestion,
  sqlFixLoading,
  scriptLive,
  scriptLiveRunning,
  onShowScriptSummary,
  onCloseScriptLive,
  isMongo = false,
  handleCopyCell,
}: ResultsPanelProps) {
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showLimitMenu, setShowLimitMenu] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'json' | 'visualize'>(isMongo ? 'json' : 'table');

  const [prevIsMongo, setPrevIsMongo] = useState(isMongo);
  if (isMongo !== prevIsMongo) {
    setPrevIsMongo(isMongo);
    if (isMongo) setViewMode('json');
  }

  const isResultsPanelVisible = panels?.results ?? false;

  return (
    <div
      className={cn(
        "border border-border bg-card flex flex-col",
        isResultsPanelVisible
          ? "flex-1 min-h-[100px] overflow-hidden"
          : "h-9 shrink-0 overflow-visible transition-all duration-200"
      )}
      onClick={() => { setShowExportMenu(false); setShowLimitMenu(false); }}
    >
      <ResultsPanelHeader
        activeTab={activeTab}
        isResultsPanelVisible={isResultsPanelVisible}
        togglePanel={togglePanel}
        queryLimit={queryLimit}
        setQueryLimit={setQueryLimit}
        handlePageChange={handlePageChange}
        sortedRows={sortedRows}
        editingCell={editingCell}
        handleSave={handleSave}
        setShowResultModal={setShowResultModal}
        viewMode={viewMode}
        setViewMode={setViewMode}
        showExportMenu={showExportMenu}
        setShowExportMenu={setShowExportMenu}
        showLimitMenu={showLimitMenu}
        setShowLimitMenu={setShowLimitMenu}
        LIMIT_OPTIONS={LIMIT_OPTIONS}
      />

      {isResultsPanelVisible && (
        <div className="flex-1 flex flex-col overflow-hidden bg-background relative min-h-0 min-w-0">
          <ResultsPanelError activeTab={activeTab} updateTabResults={updateTabResults} safeDeleteSuggestion={safeDeleteSuggestion} setSafeDeleteSuggestion={setSafeDeleteSuggestion} sqlFixSuggestion={sqlFixSuggestion} setSqlFixSuggestion={setSqlFixSuggestion} sqlFixLoading={sqlFixLoading} />

          {scriptLive ? (
            <>
              <ScriptLivePanel
                statements={scriptLive}
                running={scriptLiveRunning}
                onShowSummary={onShowScriptSummary}
                onClose={onCloseScriptLive}
              />
              {scriptLiveRunning && (
                <div className="absolute top-3 right-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-background/90 border border-border shadow-sm backdrop-blur animate-in fade-in zoom-in-95 duration-150">
                  <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
                  <span className="text-[var(--ch-text-10)] text-muted-foreground font-medium">Running...</span>
                </div>
              )}
            </>
          ) : activeTab?.results && (sortedRows.length > 0 || (activeTab.results.columns && activeTab.results.columns.length > 0)) ? (
            <>
              {viewMode === 'json' ? (
                <div className="flex-1 overflow-auto relative h-full">
                  <JsonResultsView rows={sortedRows} />
                </div>
              ) : viewMode === 'visualize' ? (
                <VisualizePanel sortedRows={sortedRows} />
              ) : (
                <ResultsPanelTable
                  activeTab={activeTab}
                  sortedRows={sortedRows}
                  sortConfig={sortConfig}
                  requestSort={requestSort}
                  editingCell={editingCell}
                  setEditingCell={setEditingCell}
                  handleSave={handleSave}
                  setContextMenuSql={setContextMenuSql}
                  selectedRowIndexes={selectedRowIndexes}
                  setSelectedRowIndexes={setSelectedRowIndexes}
                  selectionAnchor={selectionAnchor}
                  setSelectionAnchor={setSelectionAnchor}
                  setShowExportMenu={setShowExportMenu}
                  setShowLimitMenu={setShowLimitMenu}
                  handleCopyCell={handleCopyCell}
                />
              )}
              {activeTab?.status === ExecutionStatus.EXECUTING && (
                <div className="absolute top-3 right-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-background/90 border border-border shadow-sm backdrop-blur animate-in fade-in zoom-in-95 duration-150">
                  <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
                  <span className="text-[var(--ch-text-10)] text-muted-foreground font-medium">Running...</span>
                </div>
              )}
            </>
          ) : activeTab?.status === ExecutionStatus.EXECUTING ? (
            <ResultsPanelSkeleton activeTab={activeTab} />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground gap-2 select-none animate-in fade-in duration-200">
              <Table2 className="w-8 h-8 opacity-20" />
              <span className="text-xs italic">No data rows returned or empty dataset</span>
            </div>
          )}
          {pendingEdit && (() => {
            const colIdx = activeTab?.results?.columns.indexOf(pendingEdit.column) ?? -1;
            const colType = colIdx >= 0 ? (activeTab?.results?.columnTypes?.[colIdx] || activeTab?.results?.column_types?.[colIdx]) : undefined;
            return (
              <ReviewChangePanel
                column={pendingEdit.column}
                columnType={colType}
                prevValue={pendingEdit.prevValue}
                nextValue={pendingEdit.nextValue}
                onConfirm={confirmPendingEdit}
                onDiscard={discardPendingEdit}
              />
            );
          })()}
        </div>
      )}
    </div>
  );
}